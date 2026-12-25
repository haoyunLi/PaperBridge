const test = require('node:test');
const assert = require('node:assert/strict');
const markdown = import('../src/academicMarkdown.mjs');
const resources = import('../src/readerResources.mjs');

async function parse(lines, references) {
  const { parsedMarkdownBlocks } = await markdown;
  const { readerResourceIndex } = await resources;
  return readerResourceIndex(parsedMarkdownBlocks(lines.join('\n\n')), references);
}

const example = [
  'Compare Fig. 2a, Table S1 and Eq. (3) with the reference.',
  '![](plot.png)', 'Figure 2. Response to light.',
  'Table S1: Counts.', '<table><tr><td>5</td></tr></table>',
  '$$ x+y=z \\tag{3} $$',
  '再看图2、表S1和公式（3）。'
];

test('Reader resource links agree across Chinese and English, preserve order and collapse repeated mentions', async () => {
  const { links, labels } = await parse([...example,
    'Figure 2.1, Table S1-3, ref. 2, Table S10, Equation 30, Fig. 20, Table 1 and (3)',
    'eq.3, Fig. 2 and Figure 2 followed by Tab. s1 and 公式3',
    'config. 2, Stable S1, XEquation 3, Figure 2abc, Fig. 2_suffix'
  ]);
  assert.deepEqual([...labels], [[2, 'Figure 2'], [5, 'Table S1'], [6, 'Equation 3']]);
  assert.deepEqual(links.get(1), [
    { id: 2, kind: 'image', label: 'Figure 2' },
    { id: 5, kind: 'table', label: 'Table S1' },
    { id: 6, kind: 'formula', label: 'Equation 3' }
  ]);
  assert.deepEqual(links.get(7), links.get(1));
  assert.deepEqual(links.get(9).map(link => link.id), [6, 2, 5]);
  for (const id of [2, 5, 6, 8, 10]) assert.equal(links.has(id), false);
});

test('Reader accepts explicit alt text, HTML captions, matching adjacent captions and starred tags', async () => {
  const { links } = await parse([
    '见图s2、表12、公式（s9）。',
    '![图 S2：光照](plot.png)', '**Fig. s2**: 一致',
    '<table><CAPTION>表12。计数</CAPTION><tr><td>5</td></tr></table>',
    '$$ x \\tag*{ s9 } $$'
  ]);
  assert.deepEqual(links.get(1).map(link => link.label), ['Figure S2', 'Table 12', 'Equation S9']);
});

test('Reader suppresses both duplicate destinations and conflicting labels in either language', async () => {
  for (const extra of [['![Figure 2](other.png)'], ['![图2](other.png)', 'Figure 7: conflict.']]) {
    const { labels, links } = await parse([...example, ...extra, 'See Figure 2 and Fig. 7']);
    assert.equal(links.has(8 + extra.length), false);
    assert.deepEqual([...labels.values()], ['Table S1', 'Equation 3']);
  }
  const conflicts = await parse([
    '图1、图2、表3、表4、公式5和公式6',
    '![Figure 1](plot.png)', '图2：冲突',
    '表3：冲突', '<table><caption>Table 4</caption></table>',
    '$$ x \\tag{5} + y \\tag{6} $$'
  ]);
  assert.equal(conflicts.labels.size, 0);
  assert.equal(conflicts.links.size, 0);
});

test('Reader ignores references, other directions and prose that merely mentions a label', async () => {
  const { links, labels } = await parse(example, new Set([3, 5, 6]));
  assert.equal(links.size + labels.size, 0);
  const ambiguous = await parse([
    'Figure 1: above.', '![](one.png)', 'Fig. 1 shows a result.',
    '<table><tr><td>Table 2</td></tr></table>', 'Table 2. Below.',
    'Equation 3 describes a model', '$$ x = 3 $$'
  ]);
  assert.equal(ambiguous.labels.size + ambiguous.links.size, 0);
});

test('Standalone single-line numbered equations render like display math without rewriting code', async () => {
  const { renderedMarkdownText } = await import('../src/markdownRendering.mjs');
  for (const tex of ['x+y=z \\tag{3}', 'a=b \\tag*{S9}']) {
    const output = renderedMarkdownText('$$ ' + tex + ' $$');
    assert.equal(output, renderedMarkdownText('$$\n' + tex + '\n$$'));
    assert.doesNotMatch(output, /\\tag/);
    assert.equal(renderedMarkdownText('`$$ ' + tex + ' $$`'), '$$ ' + tex + ' $$');
  }
});

test('Reader selection travels through Back and Forward without entering persisted reading positions', async () => {
  const { createReadingHistory, persistedReadingPosition } = await import('../src/readingHistory.mjs');
  const history = createReadingHistory();
  const origin = { paperId: 'paper', tab: 'Reader', displayMode: 'source', block: 1, page: 1,
    search: '2', searchOrigin: 30, scrollByTab: { Reader: 10 },
    readerSelection: { text: 'Compare', id: 1, scope: 'reader', kind: 'source', anchorSource: example[0] } };
  const target = { paperId: 'paper', tab: 'Reader', displayMode: 'source', block: 2, page: 1, search: '', scrollByTab: { Reader: 250 } };
  history.record(origin);
  const restored = history.goBack(target);
  assert.deepEqual(restored, origin);
  assert.equal('readerSelection' in persistedReadingPosition(restored), false);
  assert.deepEqual(history.goForward(restored), target);
  restored.readerSelection.text = 'changed';
  assert.deepEqual(history.goBack(target), origin);
});
