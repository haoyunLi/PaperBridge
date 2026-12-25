import { characterPrefix, libraryLabel, trimLibraryText } from '../electron/library-metadata.mjs';
import { searchableText, searchKey } from './textSearch.mjs';

export function suggestedPastedTitle(cleanedText) {
  const firstLine = characterPrefix(cleanedText, 96).split(/[\r\n\v\f\u0085\u2028\u2029]/u, 1)[0];
  return firstLine.replace(/\p{White_Space}+/gu, ' ').replace(/^[# ]+|[# ]+$/g, '') || 'Pasted Text';
}

// Validate before the storage normalizer can shorten values or drop extra tags.
export function validatedLibraryLabel(title, tags) {
  const label = trimLibraryText(title);
  const values = tags.split(/[,，]/u).map(trimLibraryText).filter(Boolean);
  if (!label || characterPrefix(label, 200) !== label || values.some(value => characterPrefix(value, 40) !== value)
      || new Set(values.map(value => value.normalize('NFC'))).size > 20) {
    throw new Error('Enter a title of 1–200 characters and up to 20 tags of 40 characters each.');
  }
  return libraryLabel(label, values.join(','));
}

export function paragraphCount(item) {
  return item.translatableCount ?? item.blockCount ?? 0;
}

export function filterLibraryEntries(entries, query, scope = 'all') {
  const words = query.split(/\p{White_Space}+/u).filter(Boolean).map(searchKey);
  if (scope === 'all' && !words.length) return entries;
  return entries.filter(item => {
    const count = paragraphCount(item);
    if (scope === 'started' && !(item.translatedCount > 0 && item.translatedCount < count)) return false;
    if (scope === 'complete' && !(count > 0 && item.translatedCount === count)) return false;
    if (!words.length) return true;
    const fields = [item.name, ...(item.tags || [])].map(searchableText);
    return words.every(word => fields.some(field => field.includes(word)));
  });
}
