const test = require('node:test');
const assert = require('node:assert/strict');
const library = import('../src/library.mjs');

test('Pasted titles use the first line of the cleaned passage and respect the 96-character boundary', async () => {
  const { suggestedPastedTitle } = await library;
  assert.equal(suggestedPastedTitle('###  Detecting\t  Stars  ##\r\nText from the next line.'), 'Detecting Stars');
  assert.equal(suggestedPastedTitle('###\nNext line'), 'Pasted Text');
  assert.equal(suggestedPastedTitle('Methods\u2028Second line'), 'Methods');
  assert.equal(suggestedPastedTitle('e\u0301'.repeat(95) + '👩🏽‍🔬B'), 'e\u0301'.repeat(95) + '👩🏽‍🔬');
});

test('Label edits reject overflow instead of clipping and accept Chinese comma separators', async () => {
  const { validatedLibraryLabel } = await library;
  const name = '👩🏽‍🔬'.repeat(200);
  const tag = 'e\u0301'.repeat(40);
  const tags = [...Array.from({ length: 19 }, (_, i) => String(i)), tag, 'é'.repeat(40)];
  const label = validatedLibraryLabel(' ' + name + ' ', tags.join(' ， ') + ', ');
  assert.equal(label.libraryTitle, name);
  assert.equal(label.tags.length, 20);
  assert.ok(label.tags.includes(tag));
  assert.throws(() => validatedLibraryLabel('\u200b', ''), /1–200/);
  assert.throws(() => validatedLibraryLabel(name + '!', ''), /1–200/);
  assert.throws(() => validatedLibraryLabel('Test', tag + '!'), /40 characters/);
  assert.throws(() => validatedLibraryLabel('Test', tags.join(',') + '，extra'), /20 tags/);
});

test('Library search requires every word, normalizes accents, and counts eligible paragraphs', async () => {
  const { filterLibraryEntries } = await library;
  const entries = [
    { name: 'A Straße', tags: ['Échelle', '表格'], blockCount: 4, translatableCount: 1, translatedCount: 1 },
    { name: 'B', tags: ['表格'], blockCount: 3, translatedCount: 1 },
    { name: 'C', blockCount: 1, translatedCount: 0 },
    { name: 'Scan', blockCount: 0, translatedCount: 0 }
  ];
  assert.deepEqual(filterLibraryEntries(entries, '表格　STRASSE\te\u0301chelle'), [entries[0]]);
  assert.deepEqual(filterLibraryEntries(entries, '表格 unmatched'), []);
  assert.deepEqual(filterLibraryEntries(entries, '表格', 'started'), [entries[1]]);
  assert.deepEqual(filterLibraryEntries(entries, '', 'complete'), [entries[0]]);
  assert.deepEqual(filterLibraryEntries(entries, '  '), entries);
});
