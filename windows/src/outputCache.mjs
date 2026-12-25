// Keep results under the settings that produced them, as macOS workspaces do.
import { reviewSavedReferenceCoverage } from './references.mjs';
import { activeAIModel, aiCacheNamespace } from './aiSettings.mjs';
import { analysisSourceText, restoreStructuredTranslations, usesSharedMarkdown, withSharedMarkdownTranslation } from './academicMarkdown.mjs';
import { migrateOutputLanguages, normalizeOutputLanguage } from './outputLanguages.mjs';
import { snapshotPaperSettings } from './paperSettings.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sourceOf = block => [block.id, block.text, block.sourceMarkdown || ''];
const paperSource = paper => paper.blocks.map(sourceOf);
const modeOf = paper => paper.sourceMode || (paper.type === 'pdf' ? 'pdf' : 'text');
const scoped = (mode, key) => JSON.stringify([mode, key]);
const variantFor = (variants, mode, key) => variants?.[scoped(mode, key)] ??
  (mode === 'pdf' ? variants?.[scoped('text', key)] : undefined);
const isSummary = item => item.scope === 'summarySource' || item.scope === 'summaryTarget';
const isConnected = item => item.scope === 'fullTranslation';
// Never capture the whole settings object for a source or Undo entry. Ollama
// rejects URLs with credentials, query parameters or fragments at request time.
function outputSettings(settings) {
  const saved = snapshotPaperSettings(settings);
  if (/[@?#]/.test(saved.ollamaBaseURL || '')) delete saved.ollamaBaseURL;
  return saved;
}
const direction = settings => [aiCacheNamespace(settings), activeAIModel(settings, 'translation'), settings.sourceLanguage, settings.targetLanguage];
export const translationKey = settings => JSON.stringify([...direction(settings), settings.maxParagraphChars]);
export const connectedKey = settings => JSON.stringify(direction(settings));
export const summaryKey = settings => JSON.stringify([...direction(settings), activeAIModel(settings, 'summary')]);
export const explanationKey = (id, language, settings) => JSON.stringify([id, language, aiCacheNamespace(settings), activeAIModel(settings, 'explanation')]);

export function migrateExplanations(paper, settings) {
  const results = {};
  for (const result of Object.values(paper.paragraphExplanations || {})) {
    if (!result.settingsKey && (!settings || result.unverifiedSettings)) {
      results[`${result.id}|${result.language}`] = { ...result, unverifiedSettings: true };
      continue;
    }
    const key = result.settingsKey || explanationKey(result.id, result.language, settings);
    results[key] = { ...result, settingsKey: key };
  }
  return results;
}

export function cachedExplanation(paper, id, language, settings) {
  if (!paper || !settings) return null;
  const key = explanationKey(id, language, settings);
  const result = paper.paragraphExplanations?.[key];
  const block = paper.blocks.find(block => block.id === id);
  return block && result?.source === analysisSourceText(block) ? result : null;
}

function switchParagraphOutputs(paper, previous, next) {
  const variants = { ...paper.outputVariants };
  const sourceMode = modeOf(paper);
  const sourceSettings = { ...paper.sourceSettings };
  for (const mode of ['pdf', 'mineru']) {
    if (paper[`${mode}Blocks`] && !sourceSettings[mode]) sourceSettings[mode] = outputSettings(previous);
  }
  sourceSettings[sourceMode] = outputSettings(next);
  let result = { ...paper, sourceSettings, paragraphExplanations: migrateExplanations(paper, previous) };
  if (translationKey(previous) !== translationKey(next)) {
    variants.translations = { ...variants.translations, [scoped(sourceMode, translationKey(previous))]: paper.blocks.map(block => ({
      source: sourceOf(block), translation: block.translation || '', translationMarkdown: block.translationMarkdown,
      translationLanguage: normalizeOutputLanguage(block.translationLanguage),
      status: block.status, error: block.error, ...(block.errorCode && { errorCode: block.errorCode }), highlights: block.translationHighlights || [],
      notes: (block.notes || []).filter(note => note.kind === 'translation')
    })) };
    const saved = variantFor(variants.translations, sourceMode, translationKey(next)) || [];
    const savedBySource = new Map();
    for (const item of saved) {
      const key = JSON.stringify(item.source);
      if (!savedBySource.has(key)) savedBySource.set(key, item);
    }
    result.blocks = paper.blocks.map(block => {
      const match = savedBySource.get(JSON.stringify(sourceOf(block)));
      return { ...block, translation: match?.translation || '', translationMarkdown: match?.translationMarkdown || null,
        translationLanguage: normalizeOutputLanguage(match?.translationLanguage),
        status: match?.status || 'pending', error: match?.error || '', translationHighlights: match?.highlights || [],
        ...((block.errorCode || match?.errorCode) && { errorCode: match?.errorCode || null }),
        notes: [...(block.notes || []).filter(note => note.kind !== 'translation'), ...(match?.notes || [])] };
    });
  }
  return { ...result, outputVariants: variants };
}

function switchDocumentOutputs(current, destination, previous, next) {
  const from = modeOf(current);
  const to = modeOf(destination);
  const sourceChanged = from !== to;
  const connectedChanged = sourceChanged || connectedKey(previous) !== connectedKey(next);
  const summaryChanged = sourceChanged || summaryKey(previous) !== summaryKey(next);
  if (!connectedChanged && !summaryChanged) return destination;
  const variants = { ...destination.outputVariants };
  const result = { ...destination, outputVariants: variants };
  const source = paperSource(current);
  const target = current.blocks === destination.blocks ? source : paperSource(destination);

  if (connectedChanged) {
    const notes = (current.viewNotes || []).filter(isConnected);
    const highlights = (current.viewHighlights || []).filter(isConnected);
    if (current.connectedTranslation || current.connectedBlocks?.length || notes.length || highlights.length) {
      variants.connected = { ...variants.connected, [scoped(from, connectedKey(previous))]: {
        source, text: current.connectedTranslation, blocks: current.connectedBlocks, stale: current.connectedStale,
        connectedLanguage: normalizeOutputLanguage(current.connectedLanguage),
        connectedLanguageConflict: current.connectedLanguageConflict === true,
        contentsChecked: current.connectedContentsChecked, referenceCoverageVersion: current.connectedReferenceCoverageVersion,
        shared: current.connectedShared, batchVersion: current.connectedBatchVersion, replacement: current.connectedReplacement, notes, highlights
      } };
    }
    const saved = variantFor(variants.connected, to, connectedKey(next));
    const exact = saved && same(saved.source, target);
    // An older draft for this source can still be read and exported for review.
    const match = exact || sourceChanged ? saved : null;
    Object.assign(result, {
      connectedTranslation: match?.text || '', connectedBlocks: match?.blocks || [], connectedReplacement: match?.replacement,
      connectedLanguage: normalizeOutputLanguage(match?.connectedLanguage),
      connectedLanguageConflict: match?.connectedLanguageConflict === true,
      connectedStale: Boolean(match && (match.stale || !exact)), connectedShared: match?.shared || false,
      connectedBatchVersion: match?.batchVersion ?? null, connectedContentsChecked: match?.contentsChecked === true,
      connectedReferenceCoverageVersion: match?.referenceCoverageVersion,
      viewNotes: [...(result.viewNotes || []).filter(item => !isConnected(item)), ...(match?.notes || [])],
      viewHighlights: [...(result.viewHighlights || []).filter(item => !isConnected(item)), ...(match?.highlights || [])]
    });
  }
  if (summaryChanged) {
    const notes = (current.viewNotes || []).filter(isSummary);
    const highlights = (current.viewHighlights || []).filter(isSummary);
    if (current.summary || notes.length || highlights.length) {
      variants.summaries = { ...variants.summaries, [scoped(from, summaryKey(previous))]: { source, summary: current.summary, notes, highlights } };
    }
    const saved = variantFor(variants.summaries, to, summaryKey(next));
    const exact = saved && same(saved.source, target);
    const match = exact || sourceChanged ? saved : null;
    const summary = match?.summary || null;
    Object.assign(result, {
      summary: summary && !exact ? { ...summary, stale: true } : summary,
      viewNotes: [...(result.viewNotes || []).filter(item => !isSummary(item)), ...(match?.notes || [])],
      viewHighlights: [...(result.viewHighlights || []).filter(item => !isSummary(item)), ...(match?.highlights || [])]
    });
  }
  return result;
}

function switchPaperOutputs(current, destination, previous, next, destinationSettings = previous) {
  const paragraphs = switchParagraphOutputs(destination, destinationSettings, next);
  const restored = restoreStructuredTranslations(reviewSavedReferenceCoverage(switchDocumentOutputs(current, paragraphs, previous, next)));
  if (restored.connectedShared && !restored.connectedReplacement && !restored.connectedStale && usesSharedMarkdown(restored)
      && translationKey(destinationSettings) !== translationKey(next)) return withSharedMarkdownTranslation(restored);
  return restored;
}

export function switchOutputSettings(paper, previous, next) {
  paper = migrateOutputLanguages(paper);
  return switchPaperOutputs(paper, paper, outputSettings(previous), outputSettings(next));
}

// Variant containers are immutable. Retain their references so Undo can also
// recover a previously cached result from the model active at Undo time.
export function editOutputSnapshot(paper, settings) {
  if (!settings) return null;
  return { settings: outputSettings(settings), type: paper.type, outputVariants: paper.outputVariants,
    viewNotes: paper.viewNotes, viewHighlights: paper.viewHighlights, connectedContentsChecked: paper.connectedContentsChecked,
    connectedReferenceCoverageVersion: paper.connectedReferenceCoverageVersion };
}

// Restore the pre-edit source using the ordinary model/language cache rules.
// Only the old model's keys are written back. Keep other variants and newer
// translations outside the edited range, even if a split moved their IDs.
export function alignEditOutputs(current, entry, settings, { start, beforeEnd, afterEnd }, restoreAnnotations) {
  const snapshot = entry.beforeOutputs;
  if (!snapshot || !settings) return { current, entry };
  const previous = snapshot.settings, next = outputSettings(settings);
  const readerChanged = translationKey(previous) !== translationKey(next);
  const summaryChanged = summaryKey(previous) !== summaryKey(next);
  const draftChanged = connectedKey(previous) !== connectedKey(next);
  if (!readerChanged && !summaryChanged && !draftChanged) return { current, entry };
  const projected = switchOutputSettings({
    ...snapshot, taskSettings: previous, sourceMode: current.sourceMode, blocks: entry.beforeBlocks,
    summary: entry.beforeSummary, ...entry.beforeDraft, connectedStale: entry.beforeDraftStale
  }, previous, next);
  const variants = { ...current.outputVariants };
  const mode = modeOf(current);
  const adjusted = { ...entry };
  const active = { ...current };
  let archived = false;
  function archive(group, key, value) {
    if (!value) return;
    variants[group] = { ...variants[group], [key]: value };
    archived = true;
  }
  if (readerChanged) {
    const key = scoped(mode, translationKey(previous));
    const recent = variants.translations?.[key];
    // A translated note can be edited or removed after the split but before
    // switching models. Reapply those edits to its original translated anchor.
    const edited = entry.afterBlocks.slice(start, afterEnd);
    const archivedAnnotations = recent && edited.every((block, i) => same(recent[start + i]?.source, sourceOf(block)))
      ? restoreAnnotations(structuredClone(entry.beforeBlocks.slice(start, beforeEnd)), edited.map((block, i) => ({
        ...block, translationHighlights: recent[start + i].highlights || [],
        notes: [...(block.notes || []).filter(note => note.kind !== 'translation'), ...(recent[start + i].notes || [])]
      })), edited) : null;
    const rows = projected.outputVariants.translations[key].map((original, beforeIndex) => {
      if (beforeIndex >= start && beforeIndex < beforeEnd) {
        const updated = archivedAnnotations?.[beforeIndex - start];
        return updated ? { ...original, highlights: updated.translationHighlights || [],
          notes: (updated.notes || []).filter(note => note.kind === 'translation') } : original;
      }
      const afterIndex = beforeIndex < start ? beforeIndex : beforeIndex + afterEnd - beforeEnd;
      const row = recent?.[afterIndex];
      if (!row || !same(row.source, sourceOf(entry.afterBlocks[afterIndex]))) return original;
      if (row.status !== 'ok' && original.status === 'ok') return original;
      return { ...row, source: original.source };
    });
    if (rows.some(row => row.translation || row.translationMarkdown || row.notes?.length || row.highlights?.length || row.status === 'failed')) {
      archive('translations', key, rows);
    }
    adjusted.beforeBlocks = projected.blocks;
    adjusted.afterBlocks = entry.afterBlocks.map(block => ({ ...block, translationHighlights: [],
      notes: (block.notes || []).filter(note => note.kind !== 'translation') }));
    active.blocks = current.blocks.map((block, afterIndex) => {
      if (block.status === 'ok' || (afterIndex >= start && afterIndex < afterEnd)) return block;
      const beforeIndex = afterIndex < start ? afterIndex : afterIndex + beforeEnd - afterEnd;
      const prior = projected.blocks[beforeIndex];
      if (prior?.status !== 'ok') return block;
      return { ...block, status: prior.status, translation: prior.translation, translationMarkdown: prior.translationMarkdown,
        translationLanguage: prior.translationLanguage, error: '', errorCode: null, translationHighlights: prior.translationHighlights,
        notes: [...(block.notes || []).filter(note => note.kind !== 'translation'), ...prior.notes.filter(note => note.kind === 'translation')] };
    });
  }
  function archiveDocument(group, key, inScope, hasCurrentOutput) {
    const original = projected.outputVariants[group]?.[key];
    const recent = variants[group]?.[key];
    if (original) archive(group, key, recent ? { ...original, notes: recent.notes, highlights: recent.highlights } : original);
    if (hasCurrentOutput) return;
    for (const field of ['viewNotes', 'viewHighlights']) {
      if (!active[field]?.some(inScope) && projected[field]?.some(inScope)) {
        active[field] = [...(active[field] || []), ...projected[field].filter(inScope)];
      }
    }
  }
  if (summaryChanged) {
    archiveDocument('summaries', scoped(mode, summaryKey(previous)), isSummary, current.summary);
    adjusted.beforeSummary = projected.summary;
    adjusted.afterSummary = current.summary ? null : current.summary;
  }
  if (draftChanged) {
    archiveDocument('connected', scoped(mode, connectedKey(previous)), isConnected, current.connectedTranslation);
    adjusted.beforeDraft = null;
    if (!current.connectedTranslation && projected.connectedTranslation) {
      for (const field of Object.keys(projected)) if (field.startsWith('connected')) active[field] = projected[field];
      adjusted.beforeDraft = projected;
      adjusted.beforeDraftStale = projected.connectedStale;
    }
  }
  if (archived) active.outputVariants = variants;
  return { current: active, entry: adjusted };
}

export function switchReadingSource(paper, mode, settings) {
  paper = migrateOutputLanguages(paper);
  const destination = mode === 'mineru'
    ? { ...paper, pdfBlocks: paper.blocks, blocks: paper.mineruBlocks, extraction: 'MinerU', sourceMode: 'mineru' }
    : { ...paper, mineruBlocks: paper.blocks, blocks: paper.pdfBlocks, extraction: 'PDF.js', sourceMode: 'pdf' };
  return switchPaperOutputs(paper, destination, settings, settings, paper.sourceSettings?.[mode] || settings);
}
