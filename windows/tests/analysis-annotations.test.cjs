const test = require('node:test');
const assert = require('node:assert/strict');

const modules = Promise.all([import('../src/exportDocuments.mjs'), import('../src/annotationsMarkdown.mjs')]);
const at = day => `2026-10-${String(day).padStart(2, '0')}T12:00:00.000Z`;
const occurrences = (text, value) => text.split(value).length - 1;

function paperFixture() {
  return { name: 'Annotation export fixture', blocks: [
    { id: 1, text: 'Alpha beta gamma. Alpha repeats.', translation: 'Alpha translated text.', status: 'ok', bookmark: true,
      notes: [
        { id: 'later', text: 'gamma', offset: 11, body: 'Later paragraph note.', createdAt: at(5) },
        { id: 'first-note', text: 'Alpha', offset: 0, body: 'Combined exact-range note.', createdAt: at(3) },
        { id: 'duplicate-note', text: 'Alpha', offset: 0, body: 'Combined exact-range note.', createdAt: at(3) },
        { id: 'second-occurrence', text: 'Alpha', offset: 18, body: 'Same quote at another position.', createdAt: at(4) },
        { id: 'paper-note', scope: 'paper', text: 'Alpha', offset: 0, body: 'Paper scope note.', createdAt: at(2) },
        { id: 'translated-note', kind: 'translation', text: 'Alpha', offset: 0, body: 'Translation side note.', createdAt: at(6) },
        { id: 'invalid', text: 'Displaced quotation', offset: 0, body: 'Keep the unresolved note.', createdAt: at(7) },
        { id: 'review', text: 'Alpha', offset: 0, body: 'Review this historical note.', needsReview: true, createdAt: at(1) }
      ],
      highlights: [{ id: 'first-highlight', text: 'Alpha', offset: 0, color: 'amber', createdAt: at(1) }],
      translationHighlights: [{ id: 'translated-highlight', text: 'Alpha', offset: 0, color: 'blue', createdAt: at(6) }] },
    { id: 2, text: 'Second paragraph has no saved annotations.', translation: '', status: 'pending' },
    { id: 3, text: 'Figure legend.', resource: true,
      notes: [{ text: 'Figure', offset: 0, body: 'Resource note must remain exported.', createdAt: at(8) }] },
    { id: 4, text: 'References', heading: true },
    { id: 5, text: '[1] Citation text.', bookmark: true, page: 2,
      notes: [{ text: 'Citation', offset: 4, body: 'Reference note must remain exported.', createdAt: at(9) }] }
  ] };
}

test('Analysis places bookmarks and combined chronological Reader annotations inside the matching paragraph', async () => {
  const [{ markdownDocuments }] = await modules;
  const paper = paperFixture();
  const before = structuredClone(paper);
  const output = markdownDocuments(paper, 'French', 'analysis')[0].content;
  const first = output.slice(output.indexOf('### Paragraph 1'), output.indexOf('### Paragraph 2'));
  assert.match(first, /^### Paragraph 1\n\n> Bookmarked in PaperBridge\n\n#### Original\n\nAlpha beta gamma/);
  assert.match(first, /\n#### Highlights and Notes\n\n##### Reader · Block 1 · source · amber\n\n> Alpha\n\nNote: Combined exact-range note\./);
  assert.equal(occurrences(output, 'Combined exact-range note.'), 1);
  assert.equal(occurrences(first, '> Alpha\n'), 3, 'A distinct occurrence and the translation side remain separate from the merged note/highlight.');
  assert.ok(first.indexOf('Combined exact-range note.') < first.indexOf('Same quote at another position.'));
  assert.ok(first.indexOf('Same quote at another position.') < first.indexOf('Later paragraph note.'));
  assert.ok(first.indexOf('Later paragraph note.') < first.indexOf('Translation side note.'));
  assert.match(first, /Reader · Block 1 · translation · blue/);
  const second = output.slice(output.indexOf('### Paragraph 2'), output.indexOf('## Other Saved Highlights and Notes'));
  assert.doesNotMatch(second, /Highlights and Notes|Bookmarked/);
  assert.equal(occurrences(output, '> Bookmarked in PaperBridge'), 1);
  assert.deepEqual(paper, before, 'Export leaves annotations, IDs, ranges and timestamps unchanged.');
});

test('other scopes, review-needed or invalid anchors, omitted resources and references go to one appendix', async () => {
  const [{ markdownDocuments }] = await modules;
  const paper = paperFixture();
  const output = markdownDocuments(paper, 'French', 'analysis')[0].content;
  const start = output.indexOf('## Other Saved Highlights and Notes');
  assert.ok(start > output.indexOf('### Paragraph 2'));
  const appendix = output.slice(start);
  const body = output.slice(0, start);
  for (const note of ['Paper scope note.', 'Keep the unresolved note.', 'Review this historical note.', 'Resource note must remain exported.', 'Reference note must remain exported.']) {
    assert.equal(occurrences(appendix, note), 1);
    assert.doesNotMatch(body, new RegExp(note.replaceAll('.', '\\.')));
  }
  assert.match(appendix, /### Paper · Block 1 · source/);
  assert.match(appendix, /Reader · Block 1 · source · source changed, review needed/);
  assert.equal(occurrences(appendix, '> Source changed: this note was preserved, but its location could not be verified.'), 2);
  assert.ok(appendix.indexOf('Review this historical note.') < appendix.indexOf('Paper scope note.'));
  assert.match(appendix, /### Other Bookmarks\n\n- Block 5 · page 2: \[1\] Citation text\./);
  assert.doesNotMatch(appendix, /Combined exact-range note|Translation side note/);
});

test('PDF, article modes, summary sides and full-draft annotations keep distinct anchors and deduplicate exact notes', async () => {
  const [{ markdownDocuments }, { annotationsMarkdown }] = await modules;
  const paper = { name: 'Other surfaces', type: 'pdf', sourceMode: 'mineru', mineruMarkdown: 'Article text.',
    blocks: [{ id: 1, text: 'Article text.', sourceMarkdown: 'Article text.', status: 'pending' }],
    summary: { source: 'Summary source.', target: 'Summary translation.' }, connectedTranslation: 'Full translation.',
    pdfNotes: [
      { id: 'pdf', scope: 'pdf', page: 1, text: 'end\nstart', quote: 'end start', anchors: [{ page: 1, offset: 4, text: 'end' }, { page: 2, offset: 0, text: 'start' }], body: 'Cross-page PDF note.', createdAt: at(1) },
      { id: 'pdf-copy', scope: 'pdf', page: 1, text: 'end\nstart', quote: 'end start', anchors: [{ page: 1, offset: 4, text: 'end' }, { page: 2, offset: 0, text: 'start' }], body: 'Cross-page PDF note.', createdAt: at(1) },
      { id: 'paper-pdf', scope: 'paperPdf', page: 1, offset: 4, text: 'end', body: 'Exact Paper PDF note.', createdAt: at(2) },
      { id: 'other-page', scope: 'pdf', page: 3, offset: 4, text: 'end', body: 'Different PDF page note.', createdAt: at(3) }
    ], pdfHighlights: [{ scope: 'pdf', page: 1, text: 'end\nstart', quote: 'end start', anchors: [{ page: 1, offset: 4, text: 'end' }, { page: 2, offset: 0, text: 'start' }], color: 'coral', createdAt: at(1) }],
    viewNotes: [
      { scope: 'summarySource', text: 'Summary', offset: 0, body: 'Source summary note.', createdAt: at(4) },
      { scope: 'summaryTarget', text: 'Summary', offset: 0, body: 'Target summary note.', createdAt: at(5) },
      { scope: 'fullTranslation', text: 'Full', offset: 0, body: 'Full draft note.', createdAt: at(6) },
      ...['bilingual', 'translation'].map((displayMode, index) => ({ scope: 'paperArticle', sourceMode: 'mineru', displayMode, kind: 'source', text: 'Article',
        renderedAnchor: { offset: 0, before: '', after: ' text.' }, body: `Article ${displayMode} note.`, createdAt: at(7 + index) }))
    ], viewHighlights: [{ scope: 'summarySource', text: 'Summary', offset: 0, color: 'blue', createdAt: at(4) }] };
  const output = markdownDocuments(paper, 'French', 'analysis')[0].content;
  const appendix = output.slice(output.indexOf('## Other Saved Highlights and Notes'));
  for (const note of ['Cross-page PDF note.', 'Exact Paper PDF note.', 'Different PDF page note.', 'Source summary note.', 'Target summary note.', 'Full draft note.', 'Article bilingual note.', 'Article translation note.']) {
    assert.equal(occurrences(appendix, note), 1, note);
    assert.equal(occurrences(annotationsMarkdown(paper), note), 1, 'Direct Bilingual annotation exports must retain each note once.');
  }
  assert.equal(occurrences(appendix, '> end start'), 1);
  assert.match(appendix, /Original PDF · pages 1–2 · coral/);
  assert.match(appendix, /Paper · exact PDF · page 1/);
  assert.match(appendix, /Original PDF · page 3/);
  assert.match(appendix, /Summary · source · blue/);
  assert.match(appendix, /Summary · translation/);
  assert.match(appendix, /Full Translation/);
  assert.match(appendix, /Paper · document preview · Bilingual · starts in Original/);
  assert.match(appendix, /Paper · document preview · Translation · starts in Original/);
});

test('legacy PDF annotations sharing an ID keep their own page and quote until the offset can be recovered', async () => {
  const [{ markdownDocuments }] = await modules;
  for (const scope of ['pdf', 'paperPdf']) {
    const pdfNotes = [1, 2].map(page => ({ id: 'reused', scope, page, text: 'Quote ' + page, body: 'Same note.' }));
    const paper = { name: 'Legacy.pdf', type: 'pdf', blocks: [], pdfNotes,
      pdfHighlights: [{ id: 'reused', scope, page: 3, text: 'Third page', color: 'coral' }] };
    const before = structuredClone(paper);
    const label = scope === 'pdf' ? 'Original PDF' : 'Paper · exact PDF';
    for (const kind of ['analysis', 'bilingual']) {
      const output = markdownDocuments(paper, undefined, kind)[0].content;
      const prefix = kind === 'analysis' ? 'Note: ' : '';
      for (const page of [1, 2]) {
        assert.ok(output.includes(`${label} · page ${page} · location unverified, review needed\n\n> Quote ${page}\n\n${prefix}Same note.`));
      }
      assert.ok(output.includes(label + ' · page 3 · location unverified, review needed · coral\n\n> Third page'));
      assert.equal(occurrences(output, 'Same note.'), 2);
    }
    assert.deepEqual(paper, before);
  }
});

test('a mismatched or reversed PDF page chain cannot overwrite a verified range during export', async () => {
  const [{ markdownDocuments }] = await modules;
  const first = { page: 2, offset: 3, text: 'end' };
  const last = { page: 3, offset: 0, text: 'start' };
  const valid = { page: 2, text: 'end\nstart', quote: 'end start', anchors: [first, last] };
  const paper = { name: 'Ranges.pdf', type: 'pdf', blocks: [], pdfNotes: [
    { id: 'good', ...valid, body: 'Verified range.' },
    { id: 'bad', ...valid, page: 1, quote: 'Wrong start', body: 'Keep this note.' },
    { id: 'reversed', page: 3, text: 'Reverse order', anchors: [last, first], body: 'Reversed range.' },
    { id: 'legacy', page: 4, text: 'Legacy', offset: 2, body: 'Exact legacy note.' }
  ], pdfHighlights: [{ ...valid, color: 'teal' }, { page: 4, text: 'Legacy', anchors: [{ page: 4, text: 'Legacy', offset: 2 }], color: 'amber' }] };
  for (const kind of ['analysis', 'bilingual']) {
    const output = markdownDocuments(paper, undefined, kind)[0].content;
    assert.match(output, /Original PDF · pages 2–3 · teal\n\n> end start/);
    assert.match(output, /Original PDF · page 1 · location unverified, review needed\n\n> Wrong start/);
    assert.match(output, /Original PDF · page 3 · location unverified, review needed\n\n> Reverse order/);
    assert.doesNotMatch(output, /pages 1–3/);
    assert.match(output, /Original PDF · page 4 · amber\n\n> Legacy/);
    assert.equal(occurrences(output, '> Legacy'), kind === 'analysis' ? 1 : 2);
    for (const note of paper.pdfNotes) assert.equal(occurrences(output, note.body), 1);
  }
});

test('article exports identify the starting side without guessing it for legacy cross-paragraph selections', async () => {
  const [, { analysisAnnotations, annotationsMarkdown }] = await modules;
  const anchor = { scope: 'paperArticle', sourceMode: 'text', displayMode: 'bilingual', text: 'first\nThe',
    renderedAnchor: { offset: 14, before: 'The first\nThe ', after: ' second\nThe second\n' } };
  const paper = { blocks: ['The first', 'The second'].map((text, index) => ({ id: index + 1, text, translation: text, status: 'ok' })),
    viewNotes: [{ ...anchor, kind: 'translation', body: 'Starts on the right.' }, { ...anchor, body: 'Legacy.' }] };
  for (const output of [analysisAnnotations(paper, new Set()).appendix, annotationsMarkdown(paper)]) {
    assert.match(output, /### Paper · document preview · Bilingual · starts in Translation\n\n> first\n> The/);
    assert.match(output, /### Paper · document preview · Bilingual\n\n> first\n> The/);
    assert.doesNotMatch(output, /review needed/);
  }
});

test('repeated passages keep identical notes on different occurrences in both exports', async () => {
  const [, { analysisAnnotations, annotationsMarkdown }] = await modules;
  const paragraph = 'The measurement shows that the second signal is stable throughout the observation.';
  const item = { scope: 'fullTranslation', text: 'signal', body: 'Check again.',
    renderedAnchor: { offset: paragraph.length + 1 + paragraph.indexOf('signal'), before: 'second ', after: ' is' } };
  const occurrence = ordinal => ({ ...item, renderedAnchor: { ...item.renderedAnchor,
    passage: { paragraph, ordinal, offset: paragraph.indexOf('signal') } } });
  const paper = { blocks: [], connectedTranslation: [paragraph, paragraph].join('\n\n'),
    viewNotes: [occurrence(1), occurrence(0), occurrence(0)], viewHighlights: [{ ...occurrence(1), body: undefined, color: 'teal' }] };
  const analysis = analysisAnnotations(paper, new Set()).appendix;
  assert.equal(occurrences(analysis, '### Full Translation'), 2);
  assert.equal(occurrences(analysis, 'Note: Check again.'), 2);
  assert.equal(occurrences(annotationsMarkdown(paper), 'Check again.'), 2);
  assert.doesNotMatch(analysis, /review needed/);
});

test('undated legacy records keep stable relative order and ambiguous missing ranges are not coalesced', async () => {
  const [, { analysisAnnotations }] = await modules;
  const paper = { blocks: [{ id: 1, text: 'Alpha beta gamma delta.', notes: [
    { text: 'beta', offset: 6, body: 'Legacy first.' },
    { text: 'gamma', offset: 11, body: 'Invalid date stays second.', createdAt: 'not-a-date' },
    { text: 'Alpha', offset: 0, body: 'Known second.', createdAt: at(2) },
    { text: 'delta', offset: 17, body: 'Known first.', createdAt: at(1) },
    { text: 'Missing quote', body: 'Unlocated note.', createdAt: at(3) },
    { text: 'Missing quote', body: 'Unlocated note.', createdAt: at(3) }
  ] }] };
  const { paragraphs, appendix } = analysisAnnotations(paper, new Set([1]));
  const output = paragraphs.get(1);
  assert.ok(output.indexOf('Known first.') < output.indexOf('Known second.'));
  assert.ok(output.indexOf('Legacy first.') < output.indexOf('Invalid date stays second.'));
  assert.equal(occurrences(appendix, 'Unlocated note.'), 2, 'Equal quote text without an exact range cannot prove these are duplicate occurrences.');
});

test('rendered Markdown anchors merge exact highlight/note pairs without collapsing different contexts or note bodies', async () => {
  const [, { analysisAnnotations }] = await modules;
  const shared = { text: 'N=6', offset: null, renderedAnchor: { offset: 2, before: 'A ', after: ' layers.' }, createdAt: at(1) };
  const paper = { blocks: [{ id: 1, text: 'A [Formula] layers.', sourceMarkdown: 'A $N = 6$ layers.', notes: [
    { ...shared, body: 'One note body.' }, { ...shared, body: 'A distinct historical body.', createdAt: at(2) },
    { ...shared, renderedAnchor: { offset: 20, before: 'Second ', after: ' stack.' }, body: 'Another rendered occurrence.' }
  ], highlights: [{ ...shared, color: 'amber' }] }] };
  const output = analysisAnnotations(paper, new Set([1])).paragraphs.get(1);
  assert.equal(occurrences(output, '> N=6'), 2);
  for (const note of ['One note body.', 'A distinct historical body.', 'Another rendered occurrence.']) assert.equal(occurrences(output, note), 1);
  assert.match(output, /source · amber\n\n> N=6\n\nNote: One note body\.\n\nNote: A distinct historical body\./);
});

test('Bilingual keeps global annotation labels and Analysis omits an empty annotation appendix', async () => {
  const [{ markdownDocuments }] = await modules;
  const paper = paperFixture();
  const bilingual = markdownDocuments(paper, 'French', 'bilingual')[0].content;
  for (const label of ['## Bookmarks', '## Highlights', '## Notes', 'Reader · Block 1 · source · amber', 'Paper · Block 1 · source']) assert.ok(bilingual.includes(label));
  assert.equal(occurrences(bilingual, 'Combined exact-range note.'), 1);
  const combined = { name: 'Legacy combined record', blocks: [{ id: 1, text: 'Exact quote.', status: 'pending',
    notes: [{ id: 'combined', text: 'Exact', offset: 0, body: 'Note with its own color.', color: 'teal' }] }] };
  const combinedOutput = markdownDocuments(combined, 'French', 'bilingual')[0].content;
  assert.match(combinedOutput, /## Notes\n\n### Reader · Block 1 · source · teal\n\n> Exact\n\nNote with its own color\./);
  const clean = { name: 'Clean paper', blocks: [{ id: 1, text: 'Plain source.', status: 'pending' }] };
  const output = markdownDocuments(clean, 'French', 'analysis')[0].content;
  assert.doesNotMatch(output, /Highlights and Notes|## Bookmarks|None saved\./);
});
