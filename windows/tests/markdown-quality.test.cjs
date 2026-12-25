const test = require('node:test');
const assert = require('node:assert/strict');
const markdown = import('../src/academicMarkdown.mjs');
const paper = import('../src/paper.mjs');
test('image strips keep their captions and leading graphics cannot hide a result ending in parentheses', async () => {
  const { parsedMarkdownBlocks, readableMineruBlocks, savedResourceLayoutIssue, protectStructuredMarkdown } = await markdown;
  const { restoreMarkdown } = await import('../src/prompts.mjs');
  const panels = '![First](one(2).png) ![Second](two.png)';
  const [strip] = parsedMarkdownBlocks(panels);
  assert.equal(strip.resource, true);
  assert.equal(savedResourceLayoutIssue(strip), '');
  for (const suffix of ['The energy increased (p = 0.05)', 'See [method](#methods)', 'Then ![Second](two.png)']) {
    const source = '![First](one.png) ' + suffix;
    const [block] = readableMineruBlocks(source);
    assert.equal(block.resource, false);
    assert.equal(block.markdownKind, 'paragraph');
    const { text, tokens } = protectStructuredMarkdown(source);
    assert.equal(restoreMarkdown(text, tokens), source);
    const old = Object.freeze({ ...block, resource: true, markdownKind: 'image' });
    assert.match(savedResourceLayoutIssue(old), /saved figure includes paragraph text/);
    assert.equal(savedResourceLayoutIssue(block), '');
  }
});

test('structured section names preserve identifiers on import and in searches of older workspaces', async () => {
  const { parsedMarkdownBlocks } = await markdown;
  const { documentOutline, sectionRanges } = await import('../src/documentOutline.mjs');
  const { filteredReaderBlocks } = await import('../src/textSearch.mjs');
  const fixture = require('./mac-parity/fixtures.json').papers.find(p => p.name === 'distinct scientific section identifiers');
  const imported = parsedMarkdownBlocks(fixture.blocks.map(b => b.sourceMarkdown || b.text).join('\n\n'));
  assert.deepEqual(imported.map(b => b.text), fixture.blocks.map(b => b.text));
  const old = imported.map(b => Object.freeze({ ...b, text: b.text.replace(/[#*_]/g, '') }));
  for (const blocks of [imported, old]) {
    const headings = [0, 2, 4].map(i => ({ id: i + 1, title: fixture.blocks[i].text }));
    assert.deepEqual(documentOutline({ sourceMode: 'mineru', blocks }), headings);
    assert.deepEqual(sectionRanges(blocks).map(s => [s.title, s.ids]), headings.map(h => [h.title, [h.id, h.id + 1]]));
    assert.deepEqual(filteredReaderBlocks(blocks, 'model_A').map(b => b.id), [1]);
    assert.deepEqual(filteredReaderBlocks(blocks, 'modelA').map(b => b.id), [3]);
    assert.deepEqual(filteredReaderBlocks(blocks, 'C#').map(b => b.id), [1, 3]);
  }
});

test('scientific literals survive Markdown analysis, search, citation validation and old workspaces', async () => {
  const { parsedMarkdownBlocks, analysisSourceText, anchorText } = await markdown;
  const { summarySourceBlocks, revalidateSummaryClaims, summaryNeedsTextRefresh, markdownSummaryTextVersion } = await paper;
  const { filteredReaderBlocks } = await import('../src/textSearch.mjs');
  const source = 'We compare `model_A` and `modelA` using C# and **paired** A* search. ' +
    'The `x**2 + [$a$](path) + <T>` result uses [p_value](url) and $x_y$ with ![plot](chart.png).';
  const [fresh] = parsedMarkdownBlocks(source);
  const original = 'We compare model_A and modelA using C# and paired A* search. ' +
    'The x**2 + [$a$](path) + <T> result uses p_value and [Formula] with [Figure].';
  assert.equal(fresh.text, original);
  const legacyText = 'We compare modelA and modelA using C and paired A search. The x2 + [[Formula]](path) +  result uses pvalue and [Formula] with [Figure].';
  const old = Object.freeze({ ...fresh, text: legacyText });
  const claim = { text: 'Method', sources: [{ paragraphID: 1, quote: 'model_A and modelA using C#' }] };
  for (const block of [old, fresh]) {
    assert.equal(analysisSourceText(block), original);
    assert.equal(summarySourceBlocks([block])[0].text, original);
    assert.deepEqual(filteredReaderBlocks([block], 'p_value'), [block]);
    assert.deepEqual(revalidateSummaryClaims([claim], [block]), [claim]);
  }
  assert.equal(anchorText(old, 'source'), legacyText);
  const edited = { ...old, text: 'Locally edited paragraph.' };
  assert.equal(analysisSourceText(edited), edited.text);
  assert.deepEqual(revalidateSummaryClaims([claim], [edited])[0].sources, []);
  assert.equal(summaryNeedsTextRefresh({ blocks: [old], summary: {} }), true);
  assert.equal(summaryNeedsTextRefresh({ blocks: [fresh], summary: {} }), false);
  assert.equal(summaryNeedsTextRefresh({ blocks: [old], summary: { markdownTextVersion: markdownSummaryTextVersion } }), false);
  const [escaped] = parsedMarkdownBlocks('Unicode λ_fit and \\_escaped\\_ with `__init__` and &#95;.');
  assert.equal(escaped.text, 'Unicode λ_fit and _escaped_ with __init__ and _.');
  const operators = parsedMarkdownBlocks('Pass **kwargs through.\n\nEvaluate x**2 for A*.');
  assert.deepEqual(operators.map(block => block.text), ['Pass **kwargs through.', 'Evaluate x**2 for A*.']);
});

test('prose following a display equation reaches translation, summary and the shared draft', async () => {
  const { parsedMarkdownBlocks, savedResourceLayoutIssue, withSharedMarkdownTranslation } = await markdown;
  const { summarySourceBlocks, translationRangeIds } = await paper;
  for (const [open, close] of [['$$', '$$'], ['\\[', '\\]']]) {
    for (const equation of [open + 'r=2' + close, [open, 'r=2', close].join('\n')]) {
      const prose = 'The chamber reached equilibrium.';
      const source = equation + ' ' + prose;
      const blocks = parsedMarkdownBlocks(source);
      assert.deepEqual(blocks.map(b => [b.resource, b.sourceMarkdown]), [[true, equation], [false, prose]]);
      assert.deepEqual(summarySourceBlocks(blocks).map(b => b.text), [prose]);
      assert.deepEqual([...translationRangeIds(blocks, { scope: 'all' })], [2]);
      const draft = withSharedMarkdownTranslation({ sourceMode: 'mineru', blocks: [
        blocks[0], { ...blocks[1], status: 'ok', translation: '腔体达到平衡。', translationMarkdown: '腔体达到平衡。' }
      ] });
      assert.ok(draft.connectedTranslation.includes(equation) && draft.connectedTranslation.includes('腔体达到平衡。'));
      assert.match(savedResourceLayoutIssue({ ...blocks[0], sourceMarkdown: source }), /following text/);
      assert.equal(savedResourceLayoutIssue(blocks[0]), '');
    }
    const orphan = open + '\nv = \\frac{a}{b}';
    const blocks = parsedMarkdownBlocks(orphan + '\n\n# Results\n\nThe sensor stabilized.');
    assert.deepEqual(blocks.map(b => b.markdownKind), ['formula', 'heading', 'paragraph']);
    assert.equal(blocks[0].sourceMarkdown, orphan);
    assert.equal(blocks[2].text, 'The sensor stabilized.');
    const later = parsedMarkdownBlocks([orphan, 'The next sample cooled.', open + 'v=3' + close].join('\n\n'));
    assert.deepEqual(later.map(b => b.sourceMarkdown), [orphan, 'The next sample cooled.', open + 'v=3' + close]);
    assert.equal(later[0].incompleteFormula, true);
    const spaced = [open, 'x = a +', '', 'b', close].join('\n');
    assert.deepEqual(parsedMarkdownBlocks(spaced).map(b => b.sourceMarkdown), [spaced]);
  }
});

test('nested disclosures keep their outer caption and expose the prose that follows', async () => {
  const { parsedMarkdownBlocks } = await markdown;
  const { summarySourceBlocks, translationRangeIds } = await paper;
  const lines = ['<details>', '<summary>Results</summary>', '<!-- </details> is a literal example -->',
    '<details title="The string </details> occurs in the notes">', '<summary>Sensitivity</summary>',
    '<table><tr><td>0.81</td></tr></table>', '</details>', '<p>Outer figure caption</p>', '</details>'];
  const { savedResourceLayoutIssue } = await markdown;
  const earlier = Object.freeze({ id: 7, resource: true, markdownKind: 'html', sourceMarkdown: lines.slice(0, 7).join('\n'), notes: [{ body: 'Saved measurement.' }] });
  assert.match(savedResourceLayoutIssue(earlier), /before its outer closing tag/);
  assert.equal(earlier.notes[0].body, 'Saved measurement.');
  const [panel, discussion] = parsedMarkdownBlocks(lines.join('\n') + '\nThe results agree across all cohorts.');
  assert.equal(panel.sourceMarkdown, lines.join('\n'));
  assert.equal(panel.resource, true);
  assert.equal(savedResourceLayoutIssue(panel), '');
  assert.equal(discussion.text, 'The results agree across all cohorts.');
  assert.deepEqual(summarySourceBlocks([panel, discussion]).map(block => block.id), [2]);
  assert.deepEqual(translationRangeIds([panel, discussion]), [2]);
  const nestedTable = '<table>\n<tr><td><table><tr><td>Nested cell</td></tr></table></td></tr>\n<tr><td>Final row</td></tr>\n</table>';
  const after = parsedMarkdownBlocks(nestedTable + ' The table reports the final trial.');
  assert.deepEqual(after.map(block => block.sourceMarkdown), [nestedTable, 'The table reports the final trial.']);
});

test('resource boundaries keep table cells and code out of model requests while preserving the prose that follows', async () => {
  const { parsedMarkdownBlocks } = await markdown;
  const { summarySourceBlocks, translationRangeIds } = await paper;
  const fixtures = require('./mac-parity/fixtures.json').resourceBoundaries;
  const expected = [
    ['list', 'list', 'paragraph'], ['paragraph', 'table', 'paragraph'], ['paragraph', 'table', 'paragraph'],
    ['html', 'paragraph'], ['html', 'paragraph'], ['code', 'paragraph']
  ];
  for (const [i, source] of fixtures.entries()) {
    const blocks = parsedMarkdownBlocks(source);
    assert.deepEqual(blocks.map(block => block.markdownKind), expected[i]);
    const paragraphs = blocks.filter(block => !block.resource);
    assert.deepEqual(translationRangeIds(blocks), paragraphs.map(block => block.id));
    assert.deepEqual(summarySourceBlocks(blocks).map(block => block.text), paragraphs.map(block => block.text));
    assert.equal(paragraphs.at(-1).text, source.split('\n').at(-1));
  }
  for (const row of ['--- | not a divider', '--- | --- | ---']) {
    assert.equal(parsedMarkdownBlocks(['| A | B |', row, 'plain text'].join('\n')).some(block => block.resource), false);
  }
  assert.equal(parsedMarkdownBlocks('| One |\n| --- |\n| 12 |')[0].resource, true);
});

test('older table layouts offer recovery without changing the saved blocks or translations', async () => {
  const { parsedMarkdownBlocks } = await markdown;
  const { qualityIssues } = await paper;
  const [table, mixed] = require('./mac-parity/fixtures.json').resourceBoundaries.slice(1, 3);
  const old = [
    { id: 16, sourceMarkdown: table, text: 'Original saved text', status: 'ok', translation: '保存的译文' },
    { id: 19, resource: true, markdownKind: 'table', sourceMarkdown: mixed.slice(mixed.indexOf('<TABLE>')), text: '12.5 28 The difference remained significant.', bookmark: true }
  ];
  const snapshot = structuredClone(old);
  assert.deepEqual(qualityIssues(old).filter(issue => issue.reextract).map(issue => issue.id), [16, 19]);
  assert.deepEqual(old, snapshot);
  for (const input of [table, mixed]) assert.equal(qualityIssues(parsedMarkdownBlocks(input)).some(issue => issue.reextract), false);
});

const prose = 'The analysis describes the input data, filtering decisions, measurement assumptions and uncertainty bounds for the proposed comparison';

test('new Markdown blocks retain their parser kind without changing source, IDs or translation participation', async () => {
  const { parsedMarkdownBlocks, markdownBlockKind } = await markdown;
  const { qualityIssues, summarySourceBlocks, translationRangeIds } = await paper;
  const sources = ['# Methods', prose, '- ' + prose, '> ' + prose, '![Figure](figure.png)',
    '$$x = y$$', '| A | B |\n| --- | --- |\n| 1 | 2 |', '<div>Supplementary material</div>'];
  const blocks = parsedMarkdownBlocks(sources.join('\n\n'));
  assert.deepEqual(blocks.map(block => block.id), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(blocks.map(block => block.sourceMarkdown), sources);
  assert.deepEqual(blocks.map(block => block.markdownKind), ['heading', 'paragraph', 'list', 'quote', 'image', 'formula', 'table', 'html']);
  assert.deepEqual(blocks.map(markdownBlockKind), blocks.map(block => block.markdownKind));
  assert.deepEqual(qualityIssues(blocks).map(issue => issue.id), [2]);
  assert.deepEqual(summarySourceBlocks(blocks).map(block => block.id), [1, 2, 3, 4]);
  assert.deepEqual(translationRangeIds(blocks), [1, 2, 3, 4]);
});

test('legacy lists and quotations are protected without rewriting saved output or annotations', async () => {
  const { parsedMarkdownBlocks, markdownBlockKind } = await markdown;
  const { qualityIssues } = await paper;
  const blocks = parsedMarkdownBlocks([
    '- ' + prose,
    '* This item ends with an extracted frag-',
    '1. ' + prose,
    '2) ' + prose,
    '> This quotation ends with an extracted frag-\n> ' + prose
  ].join('\n\n')).map((block, index) => {
    const { markdownKind, ...legacy } = block;
    return { ...legacy, id: 10 + index * 3, bookmark: true, status: 'ok', translation: '已保存的译文',
      highlights: [{ text: 'analysis', offset: 6, color: 'amber' }],
      notes: [{ id: 'note-' + index, text: 'analysis', offset: 6, kind: 'source', body: 'Keep this note' }] };
  });
  const before = JSON.stringify(blocks);
  assert.deepEqual(blocks.map(markdownBlockKind), ['list', 'list', 'list', 'list', 'quote']);
  assert.deepEqual(qualityIssues(blocks), []);
  assert.equal(JSON.stringify(blocks), before);
  assert.ok(blocks.every(block => !Object.hasOwn(block, 'markdownKind')));
});

test('a structural prefix or stale kind cannot suppress warnings for real paragraph content', async () => {
  const { parsedMarkdownBlocks, markdownBlockKind } = await markdown;
  const { qualityIssues } = await paper;
  const list = parsedMarkdownBlocks('- ' + prose)[0];
  const blocks = [
    { id: 1, text: '- ' + prose },
    { id: 2, text: prose, sourceMarkdown: prose, markdownKind: 'list' },
    { id: 3, text: '- List item\n\n' + prose, sourceMarkdown: '- List item\n\n' + prose },
    { id: 4, text: '> Quoted line\n' + prose, sourceMarkdown: '> Quoted line\n' + prose },
    { ...list, id: 5, text: prose },
    { ...list, id: 6, markdownKind: 'unknown' },
    { id: 7, text: '\\- ' + prose, sourceMarkdown: '\\- ' + prose },
    { id: 8, text: prose, sourceMarkdown: '' }
  ];
  assert.deepEqual(blocks.map(markdownBlockKind), [null, 'paragraph', null, null, null, null, 'paragraph', null]);
  assert.deepEqual(qualityIssues(blocks).map(issue => issue.id), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('normal paragraph diagnostics and explicit reference exclusions remain intact', async () => {
  const { parsedMarkdownBlocks } = await markdown;
  const { qualityIssues } = await paper;
  const blocks = parsedMarkdownBlocks([
    'This sentence ends with an extracted frag-',
    'The continuation is given by',
    '123 + 456',
    prose,
    'A complete source sentence.'
  ].join('\n\n'));
  assert.deepEqual(qualityIssues(blocks).map(issue => issue.id), [1, 2, 3, 4]);
  assert.match(qualityIssues(blocks)[0].reason, /cut-off word/);
  assert.match(qualityIssues(blocks)[1].reason, /phrase appears unfinished/);
  assert.match(qualityIssues(blocks)[2].reason, /detached number/);
  assert.match(qualityIssues(blocks)[3].reason, /sentence-ending punctuation/);
  assert.deepEqual(qualityIssues(blocks, new Set([1, 3])).map(issue => issue.id), [2, 4]);
  const combined = 'e\u0301';
  const boundary = [
    { id: 1, text: 'Abstract: These introductory details are deliberately long enough to reach the warning threshold '.repeat(2) },
    { id: 2, text: combined.repeat(100) }, { id: 3, text: combined.repeat(101) }, { id: 4, text: '３ + ２０' }
  ];
  const issues = qualityIssues(boundary);
  assert.deepEqual(issues.map(issue => issue.id), [3, 4]);
  assert.match(issues[0].reason, /sentence-ending punctuation/);
  assert.match(issues[1].reason, /detached number/);
});

test('quality hints retain full graphemes in the source excerpt and exclude literal code listings', async () => {
  const { pdfListingMarkdown } = await import('../src/text.mjs');
  const { qualityIssues } = await paper;
  const tail = 'e\u0301'.repeat(155) + 'frag-';
  const source = '앞부분 ' + '研究'.repeat(35) + tail;
  const listing = 'make all\n  echo ' + 'result '.repeat(26) + '\n  save result';
  const issues = qualityIssues([
    { id: 1, text: source },
    { id: 2, text: listing, sourceMarkdown: pdfListingMarkdown(listing) },
    { id: 3, text: 'model αwhere we' },
    { id: 4, text: 'model α, where we' }
  ]);
  assert.deepEqual(issues.map(issue => issue.id), [1, 4]);
  assert.equal(issues[0].excerpt, tail);
});
