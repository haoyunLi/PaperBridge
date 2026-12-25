import { analysisSourceText, markdownBlockKind } from './academicMarkdown.mjs';
import { referenceBlockIds } from './references.mjs';

// Keep the caption and mention grammars in sync. A bare "Figure 1 shows…"
// is a reference in prose, never enough on its own to name a nearby image.
const figure = String.raw`(?:(?<![\p{L}\p{Nd}])(?:figure|fig\.?)|图)[\t\p{Zs}]*(S?\d{1,4})`;
const table = String.raw`(?:(?<![\p{L}\p{Nd}])(?:table|tab\.?)|表)[\t\p{Zs}]*(S?\d{1,4})`;
const equation = String.raw`(?:(?<![\p{L}\p{Nd}])(?:equation|eq\.?)|公式)[\t\p{Zs}]*[（(]?[\t\p{Zs}]*(S?\d{1,4})`;
const end = String.raw`(?![a-z0-9_]|[.-]\d)`;
const mentions = new RegExp('(?:' + figure + '[a-z]?|' + table + '|' + equation + ')' + end, 'giu');
const caption = prefix => new RegExp(String.raw`^\s*(?:\*\*)?` + prefix + end + String.raw`(?:\*\*)?[\t\p{Zs}]*(?:[.:：。|｜—]|$)`, 'iu');
const figureCaption = caption(figure);
const tableCaption = caption(table);
const tag = /\\tag\*?\s*\{\s*([Ss]?\d{1,4})\s*\}/g;

function resourceLinks(text, destinations) {
  const links = new Set();
  for (const [, fig, tab, eq] of text.matchAll(mentions)) {
    const label = fig ? 'Figure ' + fig.toUpperCase() : tab ? 'Table ' + tab.toUpperCase() : 'Equation ' + eq.toUpperCase();
    const target = destinations.get(label);
    if (target) links.add(target);
  }
  return [...links];
}

export function readerResourceIndex(blocks, references = referenceBlockIds(blocks)) {
  const labels = new Map(), links = new Map();
  if (!blocks.some(block => block.resource)) return { labels, links };
  // Keep reference blocks in place so a caption never skips over one.
  const entries = blocks.filter(block => block.markdownKind !== 'separator');
  const candidates = new Map(), byID = new Map();
  function add(id, kind, label) {
    const previous = candidates.get(label);
    if (!candidates.has(label)) candidates.set(label, { id, kind, label });
    else if (previous?.id !== id) candidates.set(label, null);
    if (!byID.has(id)) byID.set(id, label);
    else if (byID.get(id) !== label) byID.set(id, null);
  }
  for (const [index, block] of entries.entries()) {
    if (!block.resource || references.has(block.id)) continue;
    const kind = block.markdownKind ?? markdownBlockKind(block);
    const source = block.sourceMarkdown?.trim() || '';
    if (kind === 'formula') {
      for (const [, number] of source.matchAll(tag)) add(block.id, kind, 'Equation ' + number.toUpperCase());
    } else if (kind === 'image' || kind === 'table') {
      // MinerU places captions below images and above tables.
      const image = kind === 'image';
      const neighbor = entries[index + (image ? 1 : -1)];
      const adjacent = neighbor && !neighbor.resource && !references.has(neighbor.id) ? analysisSourceText(neighbor) : '';
      const embedded = image ? /^!\[([^\]]*)\]/.exec(source)?.[1] : /<caption>([\s\S]*?)<\/caption>/i.exec(source)?.[1];
      for (const text of [adjacent, embedded]) {
        const number = text && (image ? figureCaption : tableCaption).exec(text)?.[1];
        if (number) add(block.id, kind, (image ? 'Figure ' : 'Table ') + number.toUpperCase());
      }
    }
  }
  // Reject both duplicate labels and a single resource with conflicting labels.
  const destinations = new Map();
  for (const [label, target] of candidates) {
    if (!target || byID.get(target.id) !== label) continue;
    labels.set(target.id, label);
    destinations.set(label, target);
  }
  if (destinations.size) {
    for (const block of entries) {
      if (block.resource || references.has(block.id)) continue;
      const matches = resourceLinks(analysisSourceText(block), destinations);
      if (matches.length) links.set(block.id, matches);
    }
  }
  return { labels, links };
}
