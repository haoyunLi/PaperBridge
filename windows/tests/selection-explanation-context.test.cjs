const test = require('node:test');
const assert = require('node:assert/strict');
const prompts = import('../src/prompts.mjs');

test('Overview and plain Full Translation explain the selected occurrence with up to 2400 displayed UTF-16 units', async () => {
  const { selectionExplanationContext, selectionContext } = await prompts;
  const text = 'bank';
  const renderedText = 'A financial bank. ' + '中👩🏽‍🔬e\u0301'.repeat(450) +
    'Flood levels determine erosion. ' + 'x'.repeat(710) + ' The river bank.';
  const displayOffset = renderedText.lastIndexOf(text);
  for (const scope of ['summarySource', 'summaryTarget', 'fullTranslation']) {
    const selected = { scope, text, renderedText, displayOffset, renderedSource: 'raw Markdown secret' };
    const result = selectionExplanationContext(selected, renderedText.slice(displayOffset - 300), 300);
    assert.match(result, /Flood levels determine erosion/);
    assert.match(result, /river bank/);
    assert.doesNotMatch(result, /financial|secret|\uFFFD|[\uD800-\uDFFF]/u);
    assert.ok(result.length >= 2400 && result.length <= 2410);
    assert.doesNotMatch(selectionContext(renderedText, text, 600, { offset: displayOffset }), /Flood levels/);
  }
});

test('Repeated terms, block-local bounds and visible quotes stay on the requested side', async () => {
  const { selectionExplanationContext } = await prompts;
  const prefix = 'Unrelated private cell. ';
  const cell = 'A bank near the river bank. Data data.';
  const renderedText = prefix + cell + ' Neighboring paragraph.';
  const selection = { scope: 'fullTranslation', text: 'bank', renderedText,
    displayOffset: renderedText.lastIndexOf('bank'), lookupBounds: { start: prefix.length, end: prefix.length + cell.length } };
  assert.equal(selectionExplanationContext(selection, 'another side', 0), 'A bank near the river <selected>bank</selected>. Data data.');
  for (const change of [{ displayOffset: 0 }, { displayOffset: undefined }, { lookupBounds: null },
    { lookupBounds: { start: 0, end: 10 } }, { lookupBounds: { start: -1, end: 900 } }]) {
    assert.equal(selectionExplanationContext({ ...selection, ...change }, 'other bank', 6), 'bank');
  }
  const cross = { scope: 'fullTranslation', text: 'leftright', quote: 'left\nright', renderedText: 'A leftright B', displayOffset: 2 };
  assert.equal(selectionExplanationContext(cross), 'A left\nright B');
});

test('Explanation context strips inline image bytes and leaves Reader and PDF lookup behavior unchanged', async () => {
  const { selectionExplanationContext } = await prompts;
  const renderedText = 'data:image/png;base64,' + 'A'.repeat(5000) + ' near sample';
  const result = selectionExplanationContext({ scope: 'summaryTarget', text: 'sample', renderedText,
    displayOffset: renderedText.indexOf('sample') });
  assert.equal(result, '[local image] near sample');
  for (const scope of ['paperPdf', 'pdf', 'paper', 'paperArticle', 'reader']) {
    assert.equal(selectionExplanationContext({ scope, text: 'sample', renderedText }, 'visible sample', 8), 'visible sample');
  }
});

test('Local context bounds never change saved document offsets or enter notes', async () => {
  const { generatedSelectionOffsets } = await import('../src/markdownAnchors.mjs');
  const { applySelectionNote } = await import('../src/noteAnnotations.mjs');
  const source = 'Opening.\n\nOne 🧬 gene next to another gene.';
  const renderedText = source.replace('\n\n', '\n');
  const displayOffset = renderedText.lastIndexOf('gene');
  const captured = { context: renderedText, text: 'gene', offset: displayOffset };
  const entry = { ...generatedSelectionOffsets(captured, source), text: 'gene', kind: 'translation', scope: 'fullTranslation',
    lookupBounds: { start: renderedText.indexOf('One'), end: renderedText.length } };
  const saved = applySelectionNote({ id: 'sample', blocks: [], connectedTranslation: source }, entry, 'This occurrence', () => 'n');
  const note = saved.viewNotes[0];
  assert.equal(note.offset, source.lastIndexOf('gene'));
  assert.equal(note.displayOffset, displayOffset);
  for (const key of ['lookupBounds', 'renderedText', 'renderedSource', 'context']) assert.equal(Object.hasOwn(note, key), false);
});

test('PDF lookup uses the visible page edge and separate 600/2400 grapheme-safe windows', async () => {
  const { selectionLookupContexts, selectedTermContext } = await prompts;
  const { pdfLookupContext } = await import('../src/pdfAnchors.mjs');
  const term = 'bank';
  const middle = 'x'.repeat(405) + ' river ' + 'y'.repeat(350) + ' erosion ' + '中👩🏽‍🔬e\u0301'.repeat(300);
  for (const scope of ['paperPdf', 'pdf']) {
    for (const start of [true, false]) {
      const page = start ? term + ' ' + middle : '中👩🏽‍🔬e\u0301'.repeat(300) + ' erosion ' + 'y'.repeat(350) + ' river ' + 'x'.repeat(405) + ' ' + term;
      const prefix = start ? '' : page.slice(0, -term.length).trim();
      const { context, contextOffset } = pdfLookupContext(page, prefix, term);
      const result = selectionLookupContexts({ scope, text: term }, context, contextOffset);
      assert.equal(result.translate.length, 600);
      assert.match(result.translate, /river/);
      assert.doesNotMatch(result.translate, /erosion/);
      assert.equal(selectedTermContext(context, term, contextOffset, 'English', result.translate).sentence, result.translate);
      assert.match(result.explain, /erosion/);
      assert.ok(result.explain.length >= 2400 && result.explain.length <= 2410);
      assert.doesNotMatch(result.explain, /[\uD800-\uDFFF]|\uFFFD|^\p{Mark}|^\u200D|\u200D$/u);
      const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(page);
      const first = start ? 0 : page.length - result.explain.length;
      assert.equal(segments.containing(first).index, first);
      const last = segments.containing(first + result.explain.length - 1);
      assert.equal(last.index + last.segment.length, first + result.explain.length);
    }
  }
});

test('A repeated PDF phrase spanning a line break keeps the visible lookup offset and raw note anchor separate', async () => {
  const { selectionLookupContexts } = await prompts;
  const { pdfLookupContext, samePdfSelection } = await import('../src/pdfAnchors.mjs');
  const { applySelectionNote } = await import('../src/noteAnnotations.mjs');
  const text = 'riverbank', quote = 'river bank';
  const pageText = 'clipped secret' + text + '  erosion  ' + text;
  const visible = 'river bank erosion river bank';
  const lookup = pdfLookupContext(visible, 'river bank erosion', quote);
  assert.equal(lookup.contextOffset, visible.lastIndexOf(quote));
  const anchor = { page: 2, offset: pageText.lastIndexOf(text), text, pageText };
  for (const scope of ['paperPdf', 'pdf']) {
    const selected = { scope, ...anchor, ...lookup, quote, anchors: [anchor] };
    const result = selectionLookupContexts(selected, lookup.context, lookup.contextOffset);
    assert.equal(result.explain, 'river bank erosion <selected>river bank</selected>');
    assert.equal(result.translate, visible);
    const paper = applySelectionNote({ id: 'pdf', blocks: [] }, selected, 'This occurrence', () => 'n');
    const saved = paper.pdfNotes[0];
    assert.ok(samePdfSelection(selected, saved));
    assert.equal(saved.quote, quote);
    assert.deepEqual(saved.anchors, [{ page: 2, offset: anchor.offset, text }]);
    assert.doesNotMatch(JSON.stringify(saved), /clipped secret|erosion|contextOffset/);
  }
  assert.deepEqual(pdfLookupContext(visible, 'changed prefix', quote), { context: quote, contextOffset: 0 });
  assert.deepEqual(pdfLookupContext(visible, 'river bank', quote), { context: quote, contextOffset: 0 });
});

test('PDF lookup never expands a multi-page selection to raw anchor text', async () => {
  const { selectionLookupContexts } = await prompts;
  const selected = { scope: 'pdf', text: 'left\nright', quote: 'left right',
    anchors: [{ page: 1, text: 'left', pageText: 'private left' }, { page: 2, text: 'right', pageText: 'right private' }] };
  assert.deepEqual(selectionLookupContexts(selected, selected.quote), { translate: selected.quote, explain: selected.quote });
});
