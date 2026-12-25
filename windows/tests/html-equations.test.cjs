const test = require('node:test');
const assert = require('node:assert/strict');

async function rendered(source) {
  const { unified } = await import('unified');
  const { default: parse } = await import('remark-parse');
  const { default: asHTML } = await import('remark-rehype');
  const { markdownPlugins, rehypePlugins } = await import('../src/markdownRendering.mjs');
  const processor = unified().use(parse).use(markdownPlugins)
    .use(asHTML, { allowDangerousHtml: true }).use(rehypePlugins);
  const tree = processor.runSync(processor.parse(source), source);
  const formulas = [], plain = [];
  function visit(node) {
    if (node.tagName === 'annotation') formulas.push(node.children[0].value);
    if (node.type === 'text') plain.push(node.value);
    for (const child of node.children || []) visit(child);
  }
  visit(tree);
  return { formulas, text: plain.join('') };
}

test('standalone Markdown images expose one caption while inline graphics and explicit captions keep their layout', async () => {
  const { renderedMarkdownText } = await import('../src/markdownRendering.mjs');
  const text = source => renderedMarkdownText(source).trim();
  assert.equal(text('![Reference response](panel.png)'), 'Reference response');
  assert.equal(text('![Calibration][fig]\n\n[fig]: panel.png'), 'Calibration');
  assert.equal(text('![Panel A](a.png) ![图 B](b.png)'), 'Panel A\n图 B');
  assert.equal(text('![Panel A](a.png)  \n![图 B][b]\n\n[b]: b.png'), 'Panel A\n图 B');
  assert.equal(text('![](mark.png)![Panel B](b.png)'), 'Panel B');
  assert.equal(text('![](decorative.png)'), '');
  assert.equal(text('Observed ![marker](marker.png) below.'), 'Observed  below.');
  assert.equal(text('<figure><img src="panel.png" alt="Diagram"><figcaption>Measured gain</figcaption></figure>'), 'Measured gain');
  assert.equal(text('`![Unrendered](panel.png)`'), '![Unrendered](panel.png)');
});

test('printed prices and escaped dollars leave subsequent HTML caption math available', async () => {
  const result = await rendered('<figure><figcaption>Price \\$4, range $5–$10. Estimate \\(n+1\\), gain $g^2$.</figcaption></figure>');
  assert.deepEqual(result.formulas, ['n+1', 'g^2']);
  assert.ok(result.text.includes('Price $4, range $5–$10.'));
});

test('Markdown TeX preserves emphasis characters, quoted line breaks and code literals', async () => {
  const source = '> \\[\r\n> A=\\frac{1}{2}\r\n> \\]\r\n\r\n' +
    'See [\\(x_1*x_2\\)](https://example.org) and `\\(sample\\)`.';
  const result = await rendered(source);
  assert.deepEqual(result.formulas, ['A=\\frac{1}{2}', 'x_1*x_2']);
  assert.ok(result.text.includes('\\(sample\\)'));
  const { parseMarkdown } = await import('../src/markdownRendering.mjs');
  const link = parseMarkdown(source).children.at(-1).children.find(item => item.type === 'link');
  assert.equal(link.url, 'https://example.org');
  assert.equal(source.slice(link.children[0].position.start.offset, link.children[0].position.end.offset), '\\(x_1*x_2\\)');
});

test('unmatched and double-escaped openers do not consume a later valid equation', async () => {
  const result = await rendered('Print \\\\(plain\\\\) and \\(unpaired, then \\(x^2\\).');
  assert.deepEqual(result.formulas, ['x^2']);
  assert.ok(result.text.includes('\\(plain\\) and (unpaired'));
});

test('raw tables support nested formatting and TeX groups while preserving code examples', async () => {
  const result = await rendered('<table><tr><td><b>$$\\text{cost \\$5}$$</b></td><td><code>\\(y\\)</code></td></tr></table>');
  assert.deepEqual(result.formulas, ['\\text{cost \\$5}']);
  assert.ok(result.text.includes('\\(y\\)'));
});

test('GFM cells retain normal Markdown escapes and inline math parsing', async () => {
  const result = await rendered('| Printed | Measured |\n| --- | --- |\n| \\$x\\$ | $y$ |');
  assert.deepEqual(result.formulas, ['y']);
  assert.ok(result.text.includes('$x$'));
});
