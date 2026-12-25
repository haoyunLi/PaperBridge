import { caseFold, lookupFolding } from 'unicode-case-folding';
import { analysisSourceText } from './academicMarkdown.mjs';
import { trimWhitespace } from './sectionHeadings.mjs';

const turkic = /^(tr|az)(-|$)/i.test(Intl.DateTimeFormat().resolvedOptions().locale);
const ascii = /^[\x00-\x7f]*$/;
const marksOnly = /^\p{M}+$/u;

function canonical(value) {
  const text = (value ?? '').normalize('NFC');
  return turkic ? text.replace(/I/g, 'ı').replace(/İ/g, 'i') : text;
}

export function searchKey(value) {
  const text = canonical(value);
  return ascii.test(text) ? text.toLowerCase() : caseFold(text);
}

// A match can span a whole ligature or sharp S, but cannot start or end
// halfway through the characters produced by its Unicode case fold.
export function searchableText(raw = '') {
  const source = canonical(raw);
  if (ascii.test(source)) {
    const key = source.toLowerCase();
    return { includes: needle => key.includes(needle) };
  }
  let key = '';
  const inside = new Set();
  for (const character of source) {
    const mapping = lookupFolding(character.codePointAt(0));
    if (!mapping) key += character;
    else {
      for (const [index, point] of mapping.entries()) {
        if (index) inside.add(key.length);
        key += String.fromCodePoint(point);
      }
    }
  }
  return {
    includes(needle) {
      if (!needle) return true;
      if (marksOnly.test(needle)) return (raw ?? '').includes(needle);
      for (let at = key.indexOf(needle); at >= 0; at = key.indexOf(needle, at + 1)) {
        const end = at + needle.length;
        // Uncomposed marks such as the macron in x̄ belong to the preceding base.
        if (!inside.has(at) && !inside.has(end) && !/^\p{M}/u.test(key.slice(end, end + 2))) return true;
      }
      return false;
    }
  };
}

// Return DOM offsets, never offsets into the normalized or case-folded string.
// Most text preserves its length. Only build a boundary map for cases like
// "e\u0301" → "é" and "ß" → "ss", where highlighting could otherwise drift.
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function readerMatchRanges(raw, needle) {
  if (!needle) return [];
  const marks = marksOnly.test(needle);
  const key = marks ? raw : searchKey(raw);
  let at = key.indexOf(needle);
  if (at < 0) return [];
  let offsets;
  if (!marks && (key.length !== raw.length || raw.normalize('NFC') !== raw)) {
    offsets = new Map([[0, 0]]);
    let folded = 0;
    for (const { segment, index } of graphemes.segment(raw)) {
      folded += searchKey(segment).length;
      offsets.set(folded, index + segment.length);
    }
  }
  const ranges = [];
  while (at >= 0) {
    const end = at + needle.length;
    const startOffset = offsets ? offsets.get(at) : at;
    const endOffset = offsets ? offsets.get(end) : end;
    const valid = startOffset !== undefined && endOffset !== undefined &&
      (marks || !/^\p{M}/u.test(key.slice(end, end + 2)));
    if (valid) ranges.push({ start: startOffset, length: endOffset - startOffset });
    at = key.indexOf(needle, valid ? end : at + 1);
  }
  return ranges;
}

const readerTextCache = new WeakMap();

function readerText(block) {
  const source = analysisSourceText(block);
  const translation = block.status === 'ok' ? block.translation || '' : '';
  let cached = readerTextCache.get(block);
  if (!cached || cached.original !== source || cached.translated !== translation) {
    cached = { original: source, translated: translation,
      source: searchableText(source), translation: searchableText(translation) };
    readerTextCache.set(block, cached);
  }
  return cached;
}

export function readerSearchResults(blocks, query) {
  const needle = searchKey(trimWhitespace(query));
  const matches = new Map();
  if (!needle) return { needle, blocks, matches };
  const results = [];
  for (const block of blocks) {
    if (block.resource) continue;
    const text = readerText(block);
    const source = text.source.includes(needle), translation = text.translation.includes(needle);
    if (!source && !translation) continue;
    matches.set(block.id, { source, translation });
    results.push(block);
  }
  return { needle, blocks: results, matches };
}

export function filteredReaderBlocks(blocks, query) {
  return readerSearchResults(blocks, query).blocks;
}

export function readerMatchMode(mode, match) {
  return match && mode !== 'bilingual' && !match[mode] ? 'bilingual' : mode;
}

export function currentReaderMatch(results, targetID) {
  if (!results.needle || !results.blocks.length) return null;
  const index = Math.max(0, results.blocks.findIndex(block => block.id === targetID));
  return { index, id: results.blocks[index].id };
}
