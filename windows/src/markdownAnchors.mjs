import { structuredBlockSource } from '../electron/markdown-code-context.mjs';
import { isPdfListing } from './text.mjs';
import { referenceBlockIds } from './references.mjs';
import { generatedViewText, renderedMarkdownText } from './markdownRendering.mjs';

const generatedScopes = new Set(['fullTranslation', 'summarySource', 'summaryTarget']);
const contextSize = 32;
const markdownViews = new Set(['paperArticle', 'summarySource', 'summaryTarget', 'fullTranslation']);
const paperDisplayModes = new Set(['source', 'bilingual', 'translation']);

export function isMarkdownView(scope) {
  return markdownViews.has(scope);
}

export function paperArticleSource(paper) {
  return {
    mode: paper.sourceMode || (paper.type === 'pdf' ? 'pdf' : 'text'),
    structured: Boolean(paper.sourceMode === 'mineru' && paper.mineruMarkdown),
    blocks: paper.blocks
  };
}

export function paperPassageVisibility(block, displayMode, references) {
  const sourceOnly = Boolean(block.resource || references.has(block.id));
  const translated = block.status === 'ok' && Boolean(block.translation || block.translationMarkdown);
  const unavailable = displayMode === 'translation' && !translated && !sourceOnly;
  return {
    source: displayMode !== 'translation' || sourceOnly || unavailable,
    translation: displayMode !== 'source' && !sourceOnly && translated,
    showMissing: displayMode === 'bilingual' && !sourceOnly && !translated,
    unavailable
  };
}

export function paperUsesMarkdown(block, sourceMode, structured) {
  return structured || sourceMode === 'pdf' && isPdfListing(block);
}

const articleViews = new WeakMap();

function paperArticleText(blocks, sourceMode, structured, displayMode) {
  const key = displayMode + (structured ? '-markdown' : '-' + sourceMode);
  const cached = articleViews.get(blocks) || new Map();
  if (cached.has(key)) return cached.get(key);
  const references = referenceBlockIds(blocks);
  const parts = [], sides = [];
  let length = 0;
  for (const block of blocks) {
    const visible = paperPassageVisibility(block, displayMode, references);
    for (const kind of ['source', 'translation']) {
      if (!visible[kind]) continue;
      const markdown = paperUsesMarkdown(block, sourceMode, structured) && blockMarkdown(block, kind);
      const text = markdown ? renderedBlockText(block, markdown) : (kind === 'translation' ? block.translation : block.text) || '';
      parts.push(text, '\n');
      length += text.length + 1;
      sides.push({ end: length, kind });
    }
  }
  const article = { text: parts.join(''), sides };
  cached.set(key, article);
  articleViews.set(blocks, cached);
  return article;
}

export function paperArticleAnchorAvailable(paper, item) {
  if (!paper || !paperDisplayModes.has(item.displayMode) ||
      (item.displayMode === 'source' && paper.type === 'pdf') || !hasRenderedAnchor(item)) return false;
  const current = paperArticleSource(paper);
  let blocks = current.blocks;
  if (item.sourceMode !== current.mode) {
    if (paper.type !== 'pdf') return false;
    if (item.sourceMode === 'mineru') blocks = paper.mineruBlocks;
    else if (item.sourceMode === 'pdf') blocks = paper.pdfBlocks;
    else return false;
  }
  if (!blocks?.length) return false;
  const structured = item.sourceMode === 'mineru' && Boolean(paper.mineruMarkdown);
  const { text, sides } = paperArticleText(blocks, item.sourceMode, structured, item.displayMode);
  const offset = markdownAnnotationOffset(text, item);
  // A quote left on only the opposite language side is not a valid recovery.
  return offset !== null && (!item.kind || sides.find(side => side.end > offset)?.kind === item.kind);
}

export function validPaperArticleSelection(paper, item) {
  if (!paperArticleAnchorAvailable(paper, item) || typeof item.renderedText !== 'string' ||
      renderedAnchorOffset(item.renderedText, item) === null) return false;
  const source = item.renderedSource;
  const current = paperArticleSource(paper);
  if (item.sourceMode !== current.mode || source?.mode !== current.mode ||
      source.structured !== current.structured || source.blocks?.length !== current.blocks.length) return false;
  // Notes and highlights can change without changing the rendered article.
  return source.blocks.every((block, index) => {
    const other = current.blocks[index];
    return block === other || ['id', 'heading', 'resource', 'text', 'sourceMarkdown', 'status', 'translation', 'translationMarkdown']
      .every(key => block[key] === other[key]);
  });
}

export function blockMarkdown(block, kind) {
  return kind === 'translation' ? block?.translationMarkdown : block?.sourceMarkdown && structuredBlockSource(block);
}

export function selectionOffsets(captured, offset, markdown, anchorSource) {
  const displayOffset = captured.offset;
  if (!markdown) return { offset, displayOffset, renderedText: captured.context, anchorSource };
  const projection = { displayOffset, renderedSource: markdown, renderedText: captured.context, anchorSource };
  if (Number.isInteger(offset)) return { offset, ...projection };
  const end = displayOffset + captured.text.length;
  return {
    offset: null, ...projection,
    renderedAnchor: {
      offset: displayOffset,
      // The context window is counted in DOM UTF-16 units. Keep an emoji
      // crossing either outer edge out of the saved string.
      before: captured.context.slice(Math.max(0, displayOffset - contextSize), displayOffset).replace(/^[\udc00-\udfff]/, ''),
      after: captured.context.slice(end, end + contextSize).replace(/[\ud800-\udbff]$/, '')
    }
  };
}

// Full Translation and Overview have no stable paragraph IDs. When an entire
// rendered paragraph repeats, keep its ordinal as well as the intra-paragraph
// UTF-16 offset. An inserted introduction then cannot move a note to its twin.
function paragraphStarts(text, paragraph) {
  const starts = [];
  for (let at = text.indexOf(paragraph); at >= 0; at = text.indexOf(paragraph, at + 1)) {
    const end = at + paragraph.length;
    if ((!at || text[at - 1] === '\n') && (end === text.length || text[end] === '\n')) starts.push(at);
  }
  return starts;
}

export function generatedSelectionOffsets(captured, markdown) {
  const { context, text, offset } = captured;
  if (text && !text.includes('\n')) {
    const start = offset ? context.lastIndexOf('\n', offset - 1) + 1 : 0;
    const end = context.indexOf('\n', offset);
    const paragraph = context.slice(start, end < 0 ? context.length : end);
    if (paragraph && paragraph.length <= 4096) {
      const matches = paragraphStarts(context, paragraph);
      const ordinal = matches.indexOf(start);
      if (ordinal >= 0 && matches.length > 1) {
        const result = selectionOffsets(captured, null, markdown, markdown);
        result.renderedAnchor.passage = { paragraph, ordinal, offset: offset - start };
        return result;
      }
    }
  }
  return selectionOffsets(captured, matchingTextOffset(context, markdown, text, offset), markdown, markdown);
}

function hasRenderedAnchor(item) {
  const anchor = item?.renderedAnchor;
  return Number.isInteger(anchor?.offset) && anchor.offset >= 0 &&
    typeof anchor.before === 'string' && typeof anchor.after === 'string' && typeof item.text === 'string' && item.text.length > 0;
}

function matchesTextAt(source, offset, text) {
  return Number.isInteger(offset) && offset >= 0 && typeof text === 'string' && text.length > 0 &&
    source?.slice(offset, offset + text.length) === text;
}

function validPassage({ paragraph, ordinal, offset }, text) {
  return Number.isSafeInteger(ordinal) && ordinal >= 0 && typeof paragraph === 'string' &&
    matchesTextAt(paragraph, offset, text);
}

// The Inspector and both exports must group the same occurrence. After a
// regenerated introduction, two different paragraphs can have identical
// historical offsets and surrounding text. Navigation uses the ordinal too.
export function textAnnotationIdentity(item) {
  if (typeof item.text !== 'string' || !item.text) return null;
  const anchor = item.renderedAnchor;
  if (!anchor) return Number.isSafeInteger(item.offset) && item.offset >= 0 ? ['text', item.text, item.offset] : null;
  if (!hasRenderedAnchor(item) || !Number.isSafeInteger(anchor.offset)) return null;
  const identity = ['rendered', item.text, anchor.offset, anchor.before, anchor.after];
  if (!anchor.passage) return identity;
  if (!validPassage(anchor.passage, item.text)) return null;
  const { paragraph, ordinal, offset } = anchor.passage;
  return [...identity, paragraph, ordinal, offset];
}

export function matchingTextOffset(from, to, text, offset) {
  if (!matchesTextAt(from, offset, text)) return null;
  if (from === to) return offset;
  let fromAt = from.indexOf(text);
  let toAt = to.indexOf(text);
  let match = null;
  // Formatting can hide raw occurrences or introduce new ones.
  while (fromAt >= 0 && toAt >= 0) {
    if (fromAt === offset) match = toAt;
    fromAt = from.indexOf(text, fromAt + 1);
    toAt = to.indexOf(text, toAt + 1);
  }
  return fromAt < 0 && toAt < 0 ? match : null;
}

export function renderedAnchorOffset(text, item) {
  if (!hasRenderedAnchor(item)) return null;
  const { offset, before, after } = item.renderedAnchor;
  const end = offset + item.text.length;
  return text.slice(offset, end) === item.text &&
    text.slice(Math.max(0, offset - before.length), offset) === before &&
    text.slice(end, end + after.length) === after ? offset : null;
}

export function markdownAnnotationOffset(rendered, item, source = rendered) {
  if (typeof item?.text !== 'string' || !item.text.length || item.needsReview) return null;
  if (item.renderedAnchor ? !hasRenderedAnchor(item) : !Number.isInteger(item.offset) || item.offset < 0) return null;
  if (item.renderedAnchor?.passage) {
    const { paragraph, ordinal, offset } = item.renderedAnchor.passage;
    if (!validPassage(item.renderedAnchor.passage, item.text)) return null;
    const starts = paragraphStarts(rendered, paragraph);
    const start = starts[ordinal] ?? (starts.length === 1 ? starts[0] : null);
    return start === null ? null : start + offset;
  }
  const stored = item.renderedAnchor ? renderedAnchorOffset(rendered, item)
    : matchingTextOffset(source, rendered, item.text, item.offset);
  if (stored !== null) return stored;
  const first = rendered.indexOf(item.text);
  if (first < 0) return null;
  if (first === rendered.lastIndexOf(item.text)) return first;
  // Rendered tables flatten adjacent cells. Repeated punctuation such as "+"/"−"
  // needs an exact saved offset to identify the cell that the reader marked.
  if (!item.renderedAnchor || !/[\p{L}\p{N}]/u.test(item.text)) return null;
  // Reformatting an earlier equation can shift both occurrences equally. Only
  // recover a repeated quotation when its complete saved surroundings identify it.
  const { before, after } = item.renderedAnchor;
  if (!before && !after) return null;
  const passage = before + item.text + after;
  const at = rendered.indexOf(passage);
  return at >= 0 && at === rendered.lastIndexOf(passage) ? at + before.length : null;
}

// Use the live range for grouping while keeping the original saved record for edits and undo.
export function resolvedBlockAnnotation(item, source, markdown) {
  if (markdown || item.renderedAnchor || item.needsReview) return item;
  const offset = markdownAnnotationOffset(source, item);
  return offset !== null && offset !== item.offset ? { ...item, offset } : item;
}

const blockViews = new WeakMap();

function renderedBlockText(block, markdown) {
  if (!block) return renderedMarkdownText(markdown);
  const side = block.translationMarkdown === markdown ? 'translation' : 'source';
  const cached = blockViews.get(block) || {};
  if (cached[side]?.markdown !== markdown) {
    cached[side] = { markdown, text: renderedMarkdownText(markdown) };
    blockViews.set(block, cached);
  }
  return cached[side].text;
}

export function textAnchorAvailable(item, source, markdown, block) {
  if (generatedScopes.has(item?.scope)) {
    return typeof markdown === 'string' && markdown.length > 0 &&
      markdownAnnotationOffset(generatedViewText(item.scope, markdown), item, source) !== null;
  }
  if (!markdown) return !item?.renderedAnchor && markdownAnnotationOffset(source, item) !== null;
  return markdownAnnotationOffset(renderedBlockText(block, markdown), item, source) !== null;
}

export function validTextSelection(item, source, markdown) {
  if (item?.renderedSource && item.renderedSource !== markdown) return false;
  if (!item?.renderedAnchor) return matchesTextAt(source, item?.offset, item?.text);
  return Boolean(markdown && item.renderedSource === markdown && typeof item.renderedText === 'string' &&
    renderedAnchorOffset(item.renderedText, item) !== null);
}

export function sameTextAnchor(left, right) {
  if (left.text !== right.text) return false;
  const captured = typeof right.renderedText === 'string' ? right : left;
  if (typeof captured.renderedText === 'string') {
    const saved = captured === right ? left : right;
    return markdownAnnotationOffset(captured.renderedText, saved, captured.anchorSource) === captured.displayOffset;
  }
  if (!left.renderedAnchor && !right.renderedAnchor) return left.offset === right.offset;
  const a = textAnnotationIdentity(left);
  const b = textAnnotationIdentity(right);
  return Boolean(a && b && a.length === b.length && a.every((part, index) => part === b[index]));
}

export function sameViewAnchor(left, right) {
  return left.scope === right.scope &&
    (left.scope !== 'paperArticle' || left.displayMode === right.displayMode && left.sourceMode === right.sourceMode) && sameTextAnchor(left, right);
}
