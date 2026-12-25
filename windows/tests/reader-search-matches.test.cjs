const test = require('node:test');
const assert = require('node:assert/strict');
const search = import('../src/textSearch.mjs');

test('Find searches completed translations and original paragraphs without folding resource blocks into results', async () => {
  const { readerSearchResults, readerMatchMode, currentReaderMatch } = await search;
  const blocks = [
    { id: 1, text: 'Café observations.', translation: '观察结果。', status: 'ok' },
    { id: 5, text: 'Café observations.', resource: true },
    { id: 8, text: 'Unrelated result.', translation: 'Café', status: 'failed' },
    { id: 12, text: 'Café observations.', translation: '证据和阈值。', status: 'ok' }
  ];
  const results = readerSearchResults(blocks, '  CAFE\u0301  \n');
  assert.deepEqual(results.blocks.map(block => block.id), [1, 12]);
  assert.deepEqual(currentReaderMatch(results, null), { index: 0, id: 1 });
  assert.deepEqual(currentReaderMatch(results, 12), { index: 1, id: 12 });
  assert.deepEqual(currentReaderMatch(results, 8), { index: 0, id: 1 });
  assert.equal(readerMatchMode('translation', results.matches.get(1)), 'bilingual');
  assert.equal(readerMatchMode('source', results.matches.get(1)), 'source');
  const chinese = readerSearchResults(blocks, '阈值');
  assert.equal(readerMatchMode('source', chinese.matches.get(12)), 'bilingual');
  assert.equal(readerMatchMode('translation', chinese.matches.get(12)), 'translation');
  blocks[2].translation = '阈值';
  blocks[2].status = 'ok';
  assert.deepEqual(readerSearchResults(blocks, '阈值').blocks.map(block => block.id), [8, 12]);
  blocks[2].status = 'failed';
  assert.deepEqual(readerSearchResults(blocks, '阈值').blocks.map(block => block.id), [12]);
  assert.equal(currentReaderMatch(readerSearchResults(blocks, 'absent'), 1), null);
  const whitespace = readerSearchResults(blocks, '　 \r\n');
  assert.equal(whitespace.blocks, blocks);
  assert.equal(currentReaderMatch(whitespace, 12), null);
});

test('Range offsets preserve decomposed characters, emoji, marks, repeated mentions and whole Unicode folds', async () => {
  const { readerMatchRanges, searchKey } = await search;
  const slices = (text, query) => readerMatchRanges(text, searchKey(query))
    .map(({ start, length }) => text.slice(start, start + length));
  const text = '📄 CAFE\u0301 / café / 证据';
  assert.deepEqual(slices(text, 'café'), ['CAFE\u0301', 'café']);
  assert.deepEqual(slices(text, '证据'), ['证据']);
  assert.deepEqual(slices('Straße STRASSE', 'strasse'), ['Straße', 'STRASSE']);
  assert.deepEqual(slices('ß / S', 's'), ['S']);
  assert.deepEqual(slices('x\u0304 / x', 'x'), ['x']);
  assert.deepEqual(slices(text, '\u0301'), ['\u0301']);
  assert.deepEqual(slices('aaaaa', 'aa'), ['aa', 'aa']);
});

test('Search history keeps clicked matching paragraph independent from reading origin and selection', async () => {
  const { normalizeReadingLocation, persistedReadingPosition, sameReadingLocation } = await import('../src/readingHistory.mjs');
  const location = normalizeReadingLocation({ paperId: 'paper', tab: 'Reader', block: 10, search: 'threshold', searchTargetID: 12,
    selectedParagraphID: 5, searchOrigin: { scrollTop: 500, block: 7, offset: -20 }, scrollByTab: { Reader: 40 } });
  assert.equal(location.searchTargetID, 12);
  assert.equal(location.selectedParagraphID, 5);
  assert.equal(sameReadingLocation(location, { ...location, searchTargetID: 1 }), false);
  assert.equal(persistedReadingPosition(location).block, 7);
  assert.equal(Object.hasOwn(persistedReadingPosition(location), 'searchTargetID'), false);
  assert.equal(Object.hasOwn(normalizeReadingLocation({ ...location, search: '' }), 'searchTargetID'), false);
});

test('A 2,000-paragraph bilingual paper can be rescanned without stale or duplicate results', async () => {
  const { readerSearchResults } = await search;
  const blocks = Array.from({ length: 2000 }, (_, i) => ({ id: i + 1, status: 'ok',
    text: 'We sampled the cortical region and estimated the change in its normalized signal. '.repeat(3) + (i % 20 ? '' : 'Threshold'),
    translation: '为了检验这一假设，我们对皮层区域进行了采样，并估计了其归一化信号的变化。'.repeat(3) + (i % 20 ? '' : '阈值') }));
  for (const [query, count] of [['Threshold', 100], ['signal', 2000], ['阈值', 100], ['threshold', 100], ['nothing', 0], ['', 2000]]) {
    assert.equal(readerSearchResults(blocks, query).blocks.length, count);
  }
});
