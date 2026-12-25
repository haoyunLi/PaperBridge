import { structuredBlockSource } from '../electron/markdown-code-context.mjs';
import { protectStructuredMarkdown } from './academicMarkdown.mjs';
import { isGlobalAIError } from './aiSettings.mjs';
import { localConnectedRetry, restoreConnectedExcerpt } from './connectedTranslation.mjs';
import { normalizeOutputLanguage } from './outputLanguages.mjs';
import { onlyProtectedMarkup, restoreMarkdown } from './prompts.mjs';
import { referenceBlockIds, referenceCoverageVersion } from './references.mjs';
import { countCharacters } from './sectionHeadings.mjs';
import { sourceExcerpts } from './text.mjs';

export const structuredBatchVersion = 'markdown-1';
export const structuredInstructions = [
  'Translate this passage as one connected academic excerpt. Read the whole passage first.',
  'Use consistent terminology and resolve references across paragraphs. Keep every',
  '__PAPERBRIDGE_BREAK_N__ paragraph boundary exactly once, in order, on its own line.'
].join('\n');

const boundary = index => '__PAPERBRIDGE_BREAK_' + index + '__';
const joinParts = texts => texts.map((text, index) => (index ? '\n\n' + boundary(index) + '\n\n' : '') + text).join('');
const partTokens = (tokens, text) => tokens.filter(([marker]) => text.includes(marker));
const invalidStructure = () => Object.assign(new Error('The model changed a protected paragraph boundary. Retry this batch.'),
  { code: 'PROTECTED_MARKDOWN_CHANGED' });

// Each token is unique across the paper, including literal marker examples in
// the source. Moving an equation to a neighboring paragraph must fail validation.
export function structuredTranslationPlan(blocks, verbatimIDs = new Set(), limit = 4800) {
  const references = referenceBlockIds(blocks);
  const batches = [];
  let parts = [], length = 0, offset = 0;
  function flush() {
    if (parts.length) batches.push({ parts, source: joinParts(parts.map(part => part.text)) });
    parts = [];
    length = 0;
  }
  for (const block of blocks) {
    if (block.resource || references.has(block.id) || verbatimIDs.has(block.id)) continue;
    const payload = protectStructuredMarkdown(structuredBlockSource(block));
    const originals = new Map(payload.tokens);
    const tokens = [];
    const masked = payload.text.replace(/__PAPERBRIDGE_(?:TOKEN|BREAK)_\d+__/g, match => {
      const marker = '__PAPERBRIDGE_TOKEN_' + offset++ + '__';
      tokens.push([marker, originals.get(match) ?? match]);
      return marker;
    });
    if (!masked.trim() || onlyProtectedMarkup(masked, tokens)) continue;
    for (const text of sourceExcerpts(masked, limit)) {
      const size = countCharacters(text);
      if (parts.length && length + 36 + size > limit) flush();
      length += size + (parts.length ? 36 : 0);
      parts.push({ id: block.id, text, tokens: partTokens(tokens, text), standaloneLabel: payload.standaloneLabel });
    }
  }
  flush();
  return batches;
}

export function restoreStructuredBatch({ parts }, answer, { keepMasked = false } = {}) {
  if (typeof answer !== 'string' || !answer.trim()) throw invalidStructure();
  const text = answer.trim();
  const markers = [...text.matchAll(/__PAPERBRIDGE_BREAK_\d+__/g)];
  // TranslateGemma can omit every boundary but keep the exact Markdown
  // paragraphs. Never guess an alignment after a partial or reordered response.
  let blocks;
  if (parts.length > 1 && !markers.length) {
    blocks = text.split(/\r?\n(?:[ \t]*\r?\n)+/);
  } else {
    if (markers.some(([marker], index) => marker !== boundary(index + 1))) throw invalidStructure();
    blocks = text.split(/__PAPERBRIDGE_BREAK_\d+__/g);
  }
  if (blocks.length !== parts.length) throw invalidStructure();
  return parts.map(({ text: source, tokens }, index) => {
    const item = blocks[index].trim();
    if (!item || /PAPERBRIDGE[_ ]+(?:BREAK|TOKEN)/i.test(item.replace(/__PAPERBRIDGE_TOKEN_\d+__/g, ''))) throw invalidStructure();
    const restored = restoreConnectedExcerpt(item, tokens, source);
    return keepMasked ? item : restored;
  });
}

function restorePrefix(block, text) {
  const source = structuredBlockSource(block);
  const prefix = source.match(/^[ \t]*(?:#{1,6}|[-+*]|\d+[.)]|>)[ \t]+/)?.[0];
  if (!prefix || (block.markdownKind && !block.heading && !['list', 'quote'].includes(block.markdownKind))) return text;
  const body = text.replace(/^[ \t]*(?:#{1,6}|[-+*]|\d+[.)]|>)[ \t]+/gm, '');
  return prefix.trim() === '>' ? body.split('\n').map(line => prefix + line).join('\n') : prefix + body;
}

function connectedMarkdown(blocks, plan, batches, restored) {
  const translations = new Map(), unfinished = new Set(), failed = new Set();
  plan.forEach((batch, index) => batch.parts.forEach(({ id, tokens }, part) => {
    if (batches[index].status !== 'ok') {
      unfinished.add(id);
      if (batches[index].status === 'failed') failed.add(id);
      return;
    }
    if (!translations.has(id)) translations.set(id, { pieces: [], tokens: [] });
    translations.get(id).pieces.push(restored[index][part]);
    translations.get(id).tokens.push(...tokens);
  }));
  return blocks.map(block => {
    if (failed.has(block.id)) return '> Translation unavailable. Original text follows.\n\n' + structuredBlockSource(block);
    if (unfinished.has(block.id) || !translations.has(block.id)) return structuredBlockSource(block);
    // Prefix repair must never rewrite a line beginning with # or > inside
    // nested code. Keep protected bytes masked until this last operation.
    const { pieces, tokens } = translations.get(block.id);
    return restoreMarkdown(restorePrefix(block, pieces.join(' ')), tokens);
  }).join('\n\n');
}

// Only an explicit retry of a failed local batch can issue more than one
// request. Keep the response masked until the same whole-batch check succeeds.
async function retryLocally(batch, retry, request, translateSpans, check) {
  const translations = [];
  for (const part of batch.parts) {
    const pieces = retry === 'short' ? sourceExcerpts(part.text, 1000) : [part.text];
    const translated = [];
    for (const text of pieces) {
      check();
      const tokens = partTokens(part.tokens, text);
      if (onlyProtectedMarkup(text, tokens)) { translated.push(text); continue; }
      const answer = await request(text);
      check();
      try {
        restoreStructuredBatch({ parts: [{ text, tokens }] }, answer);
        translated.push(answer.trim());
      } catch (error) {
        if (!tokens.length || error.code !== 'PROTECTED_MARKDOWN_CHANGED') throw error;
        translated.push(await translateSpans({ text, tokens: tokens.map(([marker]) => [marker, marker]),
          standaloneLabel: part.standaloneLabel && pieces.length === 1 }));
      }
    }
    translations.push(translated.join(' '));
  }
  return joinParts(translations);
}

export function structuredDraftState(paper) {
  const legacy = Boolean(paper.connectedTranslation && paper.connectedBatchVersion !== structuredBatchVersion);
  const preserve = legacy || Boolean(paper.connectedStale && paper.connectedTranslation);
  const saved = preserve ? paper.connectedReplacement : paper.connectedBlocks;
  const batches = Array.isArray(saved) ? saved.filter(batch => batch?.kind === structuredBatchVersion) : [];
  const unfinished = batches.filter(batch => batch.status !== 'ok');
  return { legacy, preserve, batches, unfinished, ready: Boolean(paper.connectedTranslation && !preserve && !unfinished.length) };
}

export async function runStructuredTranslation({ paper, config, verbatimIDs, prepare, request, translateSpans, check, save, progress }) {
  const { preserve, batches: previous, ready } = structuredDraftState(paper);
  if (ready) return 'Using the saved connected full translation.';
  const sameLanguage = config.sourceLanguage === config.targetLanguage;
  const language = normalizeOutputLanguage(config);
  const plan = sameLanguage ? [] : structuredTranslationPlan(paper.blocks, verbatimIDs);
  const restored = [];
  const batches = plan.map((batch, index) => {
    const saved = previous[index];
    if (saved?.status === 'ok' && saved.source === batch.source &&
        saved.translationLanguage?.sourceLanguage === language.sourceLanguage && saved.translationLanguage?.targetLanguage === language.targetLanguage) {
      try {
        restored[index] = restoreStructuredBatch(batch, saved.output, { keepMasked: true });
        return saved;
      } catch { /* A malformed saved answer cannot be reused. */ }
    }
    return { kind: structuredBatchVersion, source: batch.source, translationLanguage: language, status: 'pending' };
  });
  let done = batches.filter(batch => batch.status === 'ok').length;
  let failed = 0;
  function checkpoint() {
    check();
    // Retain the displayed draft, language and annotations throughout an upgrade,
    // including when the user cancels or closes the app after a successful batch.
    if (preserve && (failed || done < plan.length)) {
      save({ connectedReplacement: [...batches] });
      return;
    }
    save({ connectedTranslation: connectedMarkdown(paper.blocks, plan, batches, restored),
      connectedBlocks: [...batches], connectedReplacement: undefined, connectedLanguage: language,
      connectedLanguageConflict: false, connectedBatchVersion: structuredBatchVersion, connectedShared: false,
      connectedStale: false, connectedContentsChecked: true, connectedReferenceCoverageVersion: referenceCoverageVersion });
  }
  if (done === plan.length) checkpoint();
  else if (!await prepare()) return '';
  for (const [index, batch] of plan.entries()) {
    if (batches[index].status === 'ok') continue;
    check();
    progress(done, plan.length, failed);
    const retry = localConnectedRetry(batch, previous[index], config.aiProvider);
    try {
      const output = retry ? await retryLocally(batch, retry, request, translateSpans, check) : await request(batch.source);
      check();
      restored[index] = restoreStructuredBatch(batch, output, { keepMasked: true });
      batches[index] = { ...batches[index], status: 'ok', output };
    } catch (error) {
      check();
      if (isGlobalAIError(config.aiProvider, error.message)) throw error;
      failed++;
      batches[index] = { ...batches[index], status: 'failed', error: error.message, errorCode: error.code,
        ...(retry === 'short' && { retryShortExcerpts: true }), ...(retry === 'markup' && { retryProtectedMarkup: true }) };
    }
    done++;
    checkpoint();
  }
  if (sameLanguage) return 'Source and target languages match. The full draft uses the original text.';
  if (preserve && failed) return 'Some passages could not be translated. Your previous full translation was kept.';
  if (failed) return 'Kept the original text for ' + failed + ' failed passage(s). Resume to retry those passages.';
  return 'Connected full translation finished. Reader translations are unchanged.';
}
