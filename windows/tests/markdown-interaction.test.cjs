const test = require('node:test');
const assert = require('node:assert/strict');
const anchors = import('../src/markdownAnchors.mjs');

test('Generated preview locators recover the intended duplicate and repeated UTF-16 word after reflow', async () => {
  const { generatedSelectionOffsets, markdownAnnotationOffset } = await anchors;
  const line = 'A 🧬 gene then gene';
  const context = [line, line, line].join('\n');
  const capture = { text: 'gene', offset: context.lastIndexOf('gene'), context };
  const saved = { ...generatedSelectionOffsets(capture, context), text: capture.text };
  assert.equal(saved.renderedAnchor.passage.ordinal, 2);
  assert.equal(saved.renderedAnchor.passage.offset, line.lastIndexOf('gene'));
  const shifted = 'Preface\n' + context;
  assert.equal(markdownAnnotationOffset(shifted, saved), shifted.lastIndexOf('gene'));
  assert.equal(markdownAnnotationOffset(line + '\n' + line, saved), null, 'two remaining copies cannot identify a missing third');
  assert.equal(markdownAnnotationOffset(line, saved), line.lastIndexOf('gene'), 'a single exact paragraph can recover');
  assert.equal(markdownAnnotationOffset('New paragraph mentioning gene', saved), null);
});

test('Clipping the context window preserves complete UTF-16 characters on both boundaries', async () => {
  const { selectionOffsets, markdownAnnotationOffset } = await anchors;
  const flank = 'x'.repeat(31);
  const context = '🧬' + flank + 'gene' + flank + '🧬';
  const item = { ...selectionOffsets({ context, offset: 33, text: 'gene' }, null, context, context), text: 'gene' };
  assert.equal(item.renderedAnchor.before, flank);
  assert.equal(item.renderedAnchor.after, flank);
  assert.equal(markdownAnnotationOffset(context, item), 33);
});

test('A stale Paper quote cannot move from its translation to the original or vice versa', async () => {
  const { paperArticleAnchorAvailable, selectionOffsets, paperArticleSource } = await anchors;
  const paper = { type: 'text', blocks: [{ id: 1, text: 'Summary', translation: 'Evidence', status: 'ok' }] };
  const captured = { context: 'Summary\nEvidence\n', text: 'Evidence', offset: 8 };
  const note = { ...selectionOffsets(captured, null, paperArticleSource(paper)), text: captured.text, kind: 'translation',
    scope: 'paperArticle', sourceMode: 'text', displayMode: 'bilingual' };
  assert.equal(paperArticleAnchorAvailable(paper, note), true);
  assert.equal(paperArticleAnchorAvailable(paper, { ...note, kind: 'source' }), false);
  const reversed = { ...paper, blocks: [{ id: 1, text: 'Evidence', translation: 'Summary', status: 'ok' }] };
  assert.equal(paperArticleAnchorAvailable(reversed, note), false);
});

test('A legacy generated locator still requires unique context when a stored offset is stale', async () => {
  const { markdownAnnotationOffset } = await anchors;
  const note = { text: 'gene', renderedAnchor: { offset: 45, before: '🧬 ', after: '.' } };
  assert.equal(markdownAnnotationOffset('A 🧬 gene. Another gene.', note), 5);
  assert.equal(markdownAnnotationOffset('A 🧬 gene. B 🧬 gene.', note), null);
});
