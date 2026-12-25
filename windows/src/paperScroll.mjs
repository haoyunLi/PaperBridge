import { revealMarkdownTarget } from './markdownLinks.mjs';

export function paperModeViewport(position, source, mode) {
  const viewports = position?.paperViewports;
  if (viewports && Object.keys(viewports).length) return viewports[source + ':' + mode] || { scrollTop: 0, anchor: null };
  return { scrollTop: position?.scrollByTab?.Paper || 0, anchor: position?.paperAnchor || null };
}

export function storePaperViewport(position, source, mode, scrollTop, anchor) {
  return { ...position, paperAnchor: anchor, scrollByTab: { ...position?.scrollByTab, Paper: scrollTop },
    paperViewports: { ...position?.paperViewports, [source + ':' + mode]: { scrollTop, anchor } } };
}

const passageSelector = '[data-paper-block-id] [data-paper-kind]';
const translationBlocks = 'p,h1,h2,h3,h4,h5,h6,blockquote,li,pre,figcaption,table';

// A preview is an independent document. Keep its index local to the article
// so replacing a tab releases its nodes and never reuses another paper's IDs.
const previewIndexes = new WeakMap();

function passageIndex(article) {
  let state = previewIndexes.get(article);
  if (!state) {
    const invalidate = () => { state.index = null; };
    state = { index: null, mutations: new MutationObserver(invalidate) };
    state.mutations.observe(article, { childList: true, subtree: true, characterData: true, attributes: true });
    article.addEventListener('load', invalidate, true);
    previewIndexes.set(article, state);
  }
  // A mode switch or style change can be followed by a synchronous snapshot.
  if (state.mutations.takeRecords().length) state.index = null;
  if (state.index) return state.index;
  const full = article.dataset.viewScope === 'fullTranslation';
  const nodes = article.querySelectorAll(full ? translationBlocks : passageSelector);
  const bySide = new Map(), byId = new Map(), ordinals = [];
  for (const [index, node] of nodes.entries()) {
    const side = full ? node.tagName : node.dataset.paperKind;
    if (!bySide.has(side)) bySide.set(side, new Map());
    const group = bySide.get(side), text = node.textContent;
    if (!group.has(text)) group.set(text, []);
    ordinals.push(group.get(text).push(node) - 1);
    if (!full) byId.set(side + ':' + node.closest('[data-paper-block-id]').dataset.paperBlockId, node);
  }
  return state.index = { nodes, ordinals, bySide, byId, bottoms: [] };
}

function firstVisiblePassage(host, article, viewport, index) {
  const layout = [host.clientWidth, host.scrollHeight, article.offsetWidth, article.offsetHeight, article.offsetTop].join(':');
  const { nodes, bottoms } = index;
  if (layout !== index.layout) {
    index.layout = layout;
    bottoms.length = 0;
  }
  const y = host.scrollTop + 1;
  // Prefix maxima remain sorted even for a blockquote containing paragraphs.
  // Measure only newly reached blocks, then binary-search when scrolling back.
  let bottom = bottoms.at(-1) ?? -Infinity;
  while (bottoms.length < nodes.length && bottom <= y) {
    const box = nodes[bottoms.length].getBoundingClientRect();
    if (box.width || box.height) bottom = Math.max(bottom, box.bottom - viewport.top + host.scrollTop);
    bottoms.push(bottom);
  }
  let low = 0, high = bottoms.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (bottoms[middle] > y) high = middle;
    else low = middle + 1;
  }
  return low;
}

function visibleTableCell(passage, viewport) {
  const tables = passage.matches('table') ? [passage] : passage.querySelectorAll('table');
  for (const [index, table] of tables.entries()) {
    const bounds = table.getBoundingClientRect();
    if (bounds.top > viewport.top + 1 || bounds.bottom <= viewport.top + 1) continue;
    const left = Math.max(bounds.left, viewport.left), right = Math.min(bounds.right, viewport.right);
    for (const row of table.rows) {
      const rowBounds = row.getBoundingClientRect();
      if (rowBounds.bottom <= viewport.top + 1 || rowBounds.top >= viewport.bottom) continue;
      for (const cell of row.cells) {
        const box = cell.getBoundingClientRect();
        if (box.width <= 0 || box.right <= left + 1 || box.left >= right) continue;
        return { index, row: row.rowIndex, column: cell.cellIndex, text: cell.textContent,
          top: box.top - viewport.top, left: box.left - bounds.left, scrolled: table.scrollLeft !== 0 };
      }
    }
  }
  return null;
}

export function capturePreviewAnchor(host) {
  const article = host?.querySelector('.document-preview[data-view-scope]');
  if (!article || host.scrollTop <= 0) return null;
  const full = article.dataset.viewScope === 'fullTranslation';
  const viewport = host.getBoundingClientRect();
  const cache = passageIndex(article);
  const index = firstVisiblePassage(host, article, viewport, cache);
  const passage = cache.nodes[index];
  if (!passage || !passage.textContent) return null;
  const bounds = passage.getBoundingClientRect();
  if (bounds.top >= viewport.bottom) return null;
  const cell = visibleTableCell(passage, viewport);
  const location = { text: passage.textContent, offset: bounds.top - viewport.top, scrollTop: host.scrollTop,
    ordinal: cache.ordinals[index], ...(cell && { cell }) };
  if (full) return { ...location, scope: 'fullTranslation', index, tag: passage.tagName };
  return { ...location, blockId: passage.closest('[data-paper-block-id]').dataset.paperBlockId,
    side: passage.dataset.paperKind, source: article.dataset.sourceMode, display: article.dataset.displayMode };
}

function findPreviewPassage(article, anchor) {
  const full = anchor.scope === 'fullTranslation';
  if (full ? article.dataset.viewScope !== 'fullTranslation' :
    article.dataset.viewScope !== 'paperArticle' || article.dataset.sourceMode !== anchor.source || article.dataset.displayMode !== anchor.display) return null;
  const { nodes, bySide, byId } = passageIndex(article);
  const matching = bySide.get(full ? anchor.tag : anchor.side)?.get(anchor.text);
  if (!matching) return null;
  if (full) {
    const indexed = nodes[anchor.index];
    if (anchor.ordinal === undefined && indexed?.tagName === anchor.tag && indexed.textContent === anchor.text) return indexed;
  } else {
    const indexed = byId.get(anchor.side + ':' + anchor.blockId);
    if (indexed?.textContent === anchor.text) return indexed;
  }
  if (Number.isSafeInteger(anchor.ordinal) && anchor.ordinal >= 0 && matching[anchor.ordinal]) return matching[anchor.ordinal];
  return matching.length === 1 ? matching[0] : null;
}

export function restorePreviewAnchor(host, anchor, saved) {
  if (!host || !anchor || !Number.isFinite(anchor.offset) || anchor.scrollTop !== saved) return false;
  const article = host.querySelector('.document-preview[data-view-scope]');
  const passage = article && findPreviewPassage(article, anchor);
  if (!passage) return false;
  let target = passage, savedOffset = anchor.offset;
  const cell = anchor.cell;
  if (cell && [cell.index, cell.row, cell.column].every(value => Number.isSafeInteger(value) && value >= 0) &&
      Number.isFinite(cell.top) && Number.isFinite(cell.left)) {
    const table = passage.matches('table') && cell.index === 0 ? passage : passage.querySelectorAll('table')[cell.index];
    const node = table?.rows[cell.row]?.cells[cell.column];
    if (node && node.textContent === cell.text) {
      target = node;
      revealMarkdownTarget(target);
      savedOffset = cell.top;
      if (cell.scrolled) table.scrollLeft += node.getBoundingClientRect().left - table.getBoundingClientRect().left - cell.left;
      else table.scrollLeft = 0;
    }
  }
  if (target === passage) revealMarkdownTarget(target);
  const bounds = target.getBoundingClientRect();
  const offset = Math.max(savedOffset, 1 - bounds.height);
  host.scrollTop += bounds.top - host.getBoundingClientRect().top - offset;
  return true;
}
