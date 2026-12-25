const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { crc32, deflateRawSync } = require('node:zlib');
const { findMineruMarkdown, readMineruMarkdown, readMineruPageHints, unpackMineruArchive } = require('../electron/mineru-output.cjs');
const { keepMineruResult, findPaperMineruMarkdown, removeMineruResult } = require('../electron/mineru-resources.cjs');
const { writeBundle } = require('../electron/bundle.cjs');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'paperbridge-mineru-output-'));
  t.after(() => {
    assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep));
    fs.rmSync(root, { recursive: true, force: true });
  });
  return (name, content) => {
    const file = path.join(root, name);
    if (content !== undefined) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content);
    }
    return file;
  };
}

function archive(entries) {
  const locals = [];
  const directory = [];
  let offset = 0;
  for (const { name, content, deflated = false, uncompressedSize, mode = 0o100644 } of entries) {
    const filename = Buffer.from(name);
    const source = Buffer.from(content);
    const bytes = deflated ? deflateRawSync(source) : source;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6); // UTF-8 file names.
    local.writeUInt16LE(deflated ? 8 : 0, 8);
    local.writeUInt32LE(crc32(source), 14);
    local.writeUInt32LE(bytes.length, 18);
    local.writeUInt32LE(uncompressedSize ?? source.length, 22);
    local.writeUInt16LE(filename.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(0x314, 4); // Unix permissions and file type.
    local.copy(central, 6, 4, 30);
    central.writeUInt32LE((mode << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    locals.push(local, filename, bytes);
    directory.push(central, filename);
    offset += local.length + filename.length + bytes.length;
  }
  const central = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}

test('Older saved Markdown locates its original resource folder after linked image support changes', t => {
  const file = fixture(t);
  const id = 'f'.repeat(64);
  const dir = 'mineru/' + id + '/legacy/auto/';
  file(dir + 'panel.png', 'ordinary image');
  file(dir + 'panel(2).png', 'second panel');
  const ordinary = '![First](panel.png)';
  const source = '# Measurements\n\n' + ordinary + '\n\n[![Second](panel(2).png)](appendix.pdf)';
  const markdownFile = file(dir + 'paper.md', source);
  const earlier = source.replace(ordinary, '![First](data:image/png;base64,' + Buffer.from('ordinary image').toString('base64') + ')');
  assert.notEqual(earlier, readMineruMarkdown(markdownFile));
  assert.equal(findPaperMineruMarkdown(file('.'), { id, mineruMarkdown: earlier }), markdownFile);
  assert.equal(findPaperMineruMarkdown(file('.'), { id, mineruMarkdown: earlier.replace('Measurements', 'Different measurement') }), null);
});

test('Folded HTML and nested Markdown links retain their supplements after moving an export', async t => {
  const file = fixture(t);
  const markdown = [
    '# Calibration records', '',
    '<details><summary>Supplementary measurements</summary>',
    '<a title="Data sheet" href="data/heat&amp;time.csv?run=2&amp;view=raw">Measurements</a>',
    '<code><a href="data/example.csv">Example only</a></code>', '</details>', '',
    '[![Reference panel](images/panel(2).jpg)](supplement/revision(2).pdf)', '',
    '[Original protocol][protocol]', '', '[protocol]: supplement/protocol.md'
  ].join('\n');
  const protocol = '<a href="../data/heat&amp;time.csv">Archived measurements</a>';
  const entries = { 'data/heat&time.csv': 'heat,time\n0.8,1.2\n', 'supplement/revision(2).pdf': '%PDF-1.4\n',
    'images/panel(2).jpg': 'panel bytes', 'supplement/protocol.md': protocol };
  const zip = file('input.zip', archive([{ name: 'markdown.md', content: markdown }, ...Object.entries(entries).map(([name, content]) => ({ name, content })),
    { name: 'data/example.csv', content: 'example only' }]));
  const source = await unpackMineruArchive(zip, file('parsed'), () => {});
  for (const [name, expected] of Object.entries(entries)) assert.equal(fs.readFileSync(path.join(path.dirname(source), name), 'utf8'), expected, name);
  assert.equal(fs.existsSync(path.join(path.dirname(source), 'data/example.csv')), false);
  const saved = readMineruMarkdown(source);
  assert.match(saved, /!\[Reference panel\]\(data:image\/jpeg;base64,/);
  const result = writeBundle(file('.'), { name: 'Calibration', type: 'text', sourceMode: 'mineru' },
    [{ kind: 'original', filename: 'original.md', content: markdown }], null, path.dirname(source));
  assert.deepEqual(result.missingAssetPaths, []);
  const moved = file('relocated');
  fs.renameSync(result.folder, moved);
  const exported = fs.readFileSync(path.join(moved, 'original.md'), 'utf8');
  assert.match(exported, /href="assets\/source\/data\/heat%26time\.csv\?run=2&amp;view=raw"/);
  assert.match(exported, /\[!\[Reference panel\]\(assets\/source\/images\/panel%282%29\.jpg\)\]\(assets\/source\/supplement\/revision%282%29\.pdf\)/);
  assert.match(exported, /<code><a href="data\/example\.csv">Example only<\/a><\/code>/);
  for (const [name, expected] of Object.entries(entries)) assert.equal(fs.readFileSync(path.join(moved, 'assets', 'source', name), 'utf8'), expected);
});

test('MinerU 4.x ZIP keeps referenced attachments through saved resources and portable export', async t => {
  const file = fixture(t);
  const id = 'd'.repeat(64);
  const csv = Buffer.from('method,score\nA,42\n');
  const supplement = 'Supplementary material\n'.repeat(50);
  const markdown = [
    '# Main result',
    '[Measurements](./data/%E8%AF%95%E9%AA%8C%20results.csv?view=table#rows)',
    '[Appendix](supplements/paper.md)',
    '<img src="figures/panel%201.png">',
    '[Code only](https://example.org) `[Hidden](data/ignored.csv)`',
    '[Duplicate](data/duplicate.csv) [Device](data/CON.txt)',
    '[Link](data/symlink.csv) [Reserved](.paperbridge-result.json)',
    '[Escape](%2e%2e%2foutside.csv)'
  ].join('\n\n');
  const zip = file('parser.zip', archive([
    { name: 'data/试验 results.csv', content: csv, deflated: true },
    { name: 'supplements/paper.md', content: supplement },
    { name: 'figures/panel 1.png', content: 'Figure bytes' },
    { name: 'images/standard.png', content: 'Standard MinerU figure' },
    { name: 'data/ignored.csv', content: 'Unreferenced bytes' },
    { name: 'data/duplicate.csv', content: 'One candidate' },
    { name: 'data/Duplicate.csv', content: 'Conflicting candidate' },
    { name: 'data/CON.txt', content: 'Reserved device path' },
    { name: 'data/symlink.csv', content: '../outside.csv', mode: 0o120777 },
    { name: '.paperbridge-result.json', content: 'Reserved application marker' },
    { name: 'structured_content.json', content: '{"pages":[{"page_idx":4,"blocks":[{"content":"Main result"}]}]}' },
    { name: 'markdown.md', content: markdown }
  ]));
  file('outside.csv', 'Do not change');
  const source = await unpackMineruArchive(zip, file('result'), () => {});
  assert.equal(source, file('result/markdown.md'));
  assert.equal(fs.readFileSync(source, 'utf8'), markdown);
  assert.deepEqual(fs.readdirSync(file('result/data')), ['试验 results.csv']);
  assert.equal(fs.readFileSync(file('outside.csv'), 'utf8'), 'Do not change');
  assert.equal(fs.existsSync(file('result/.paperbridge-result.json')), false);
  assert.equal(fs.readFileSync(file('result/images/standard.png'), 'utf8'), 'Standard MinerU figure');
  const embedded = readMineruMarkdown(source);
  const mineruResourceId = keepMineruResult(file(''), id, source, embedded);
  const restored = findPaperMineruMarkdown(file(''), { id, mineruResourceId, mineruMarkdown: embedded });
  assert.deepEqual(readMineruPageHints(restored), [{ page: 5, text: 'Main result' }]);
  const bundle = writeBundle(file(''), { name: 'Kit', type: 'text', sourceMode: 'mineru' },
    [{ kind: 'original', name: 'Original', filename: 'paper_original.md', content: embedded }], null, path.dirname(restored));
  const original = fs.readFileSync(path.join(bundle.folder, 'paper_original.md'), 'utf8');
  const measurements = original.match(/\[Measurements\]\((assets\/[^?]+\.csv)\?view=table#rows\)/)?.[1];
  const appendix = original.match(/\[Appendix\]\((assets\/[^)]+\.md)\)/)?.[1];
  assert.ok(measurements && appendix);
  assert.deepEqual(fs.readFileSync(path.join(bundle.folder, decodeURIComponent(measurements))), csv);
  assert.equal(fs.readFileSync(path.join(bundle.folder, appendix), 'utf8'), supplement);
  assert.equal(bundle.assets, 3);
  assert.ok(bundle.missingAssetPaths.includes('.paperbridge-result.json'));
});

test('moved supplements follow nested Markdown and retain original attachment names', async t => {
  const file = fixture(t);
  const guide = '[Series](tables/series.markdown)\n\n[PDF](../original.pdf#page=2)';
  const series = '[Guide](../guide.md#top) [A](<A/试验 #1.csv>) [B](B/count.csv) [Missing](../missing.png)';
  const main = '[Guide](supplements/guide.md#top) and [PDF](original.pdf#page=1)';
  // Encode the literal hash to distinguish it from a link fragment.
  const savedSeries = series.replace('#1.csv', '%231.csv');
  const entries = [
    ['markdown.md', main], ['supplements/guide.md', guide], ['supplements/tables/series.markdown', savedSeries],
    ['supplements/tables/A/试验 #1.csv', 'trial number one'], ['supplements/tables/B/count.csv', 'other series'],
    ['private.csv', 'unreferenced']
  ];
  const zip = file('portable.zip', archive(entries.map(([name, content]) => ({ name, content }))));
  const source = await unpackMineruArchive(zip, file('staged'), () => {});
  assert.equal(fs.existsSync(file('staged/private.csv')), false);
  const pdf = file('article.pdf', 'PDF bytes');
  const result = writeBundle(file(''), { name: 'Paper', type: 'pdf', sourceMode: 'mineru' },
    [{ filename: 'paper_original.md', content: fs.readFileSync(source, 'utf8') }], pdf, path.dirname(source));
  assert.deepEqual(result.missingAssetPaths, ['supplements/missing.png']);
  assert.deepEqual(result.unscannedMarkdownPaths, []);
  assert.equal(result.assets, 5);
  const moved = file('Moved paper');
  fs.renameSync(result.folder, moved);
  const exported = fs.readFileSync(path.join(moved, 'paper_original.md'), 'utf8');
  assert.ok(exported.includes('[PDF](original.pdf#page=1)'));
  const movedGuide = path.join(moved, exported.match(/\[Guide\]\(([^#)]+)#top\)/)[1]);
  assert.equal(fs.readFileSync(movedGuide, 'utf8'), guide);
  const relativeToGuide = name => path.resolve(path.dirname(movedGuide), name);
  assert.equal(fs.readFileSync(relativeToGuide('../original.pdf'), 'utf8'), 'PDF bytes');
  assert.equal(fs.readFileSync(relativeToGuide('tables/series.markdown'), 'utf8'), savedSeries);
  assert.equal(fs.readFileSync(relativeToGuide('tables/A/试验 #1.csv'), 'utf8'), 'trial number one');
  assert.equal(fs.readFileSync(relativeToGuide('tables/B/count.csv'), 'utf8'), 'other series');
});

test('code examples keep literal paths in containers while real links in a list continuation still resolve', async () => {
  const { rewriteAssetUrls } = require('../electron/markdown-assets.cjs');
  const { parsedMarkdownBlocks, protectStructuredMarkdown } = await import('../src/academicMarkdown.mjs');
  const doc = ['> - ~~~html', '>   <img src="image.png">', '>   ~~~', '',
    '- The readings were recorded.', '    See [the table](data.csv).', '',
    '    The example follows.', '', '        ![table](image.png)'].join('\n');
  const seen = [];
  const rewritten = rewriteAssetUrls(doc, (url, kind) => { seen.push([url, kind]); return 'offline/' + url; }, { includeLinks: true });
  assert.deepEqual(seen, [['data.csv', 'link']]);
  assert.equal(rewritten, doc.replace('](data.csv)', '](offline/data.csv)'));
  const blocks = parsedMarkdownBlocks(doc);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].resource, true);
  assert.equal(blocks[1].markdownKind, 'list');
  assert.equal(blocks[1].resource, false);
  const protectedList = protectStructuredMarkdown(blocks[1].sourceMarkdown);
  assert.ok(protectedList.text.includes('The readings were recorded.'));
  assert.ok(protectedList.tokens.some(([, text]) => text.includes('![table](image.png)')));
  assert.ok(!protectedList.text.includes('image.png'));
});

test('wrapped and reference-style assets survive import, separate Reader blocks and a moved bundle', async t => {
  const file = fixture(t);
  const image = Buffer.from('test figure bytes');
  const main = [
    '![Detector\r\nresponse](figures/panel.png)',
    '[Full measurements](data/main.csv\r\n   "Second exposure")',
    '[Supplement][Guide ID] and [guide id][].',
    '![Detector][plot] and [download the original figure][PLOT].',
    '[guide id]:\r\n  <protocol/guide.md#readings> "Protocol"\r\n[plot]: figures/panel.png "Panel A"',
    '[guide id]: private.csv\r\n[unused]: private.csv',
    'Code: ' + '\x60[unused]\x60 and <code>[unused]</code>.',
    '    [unused]\r\n\r\n<!-- [unused] -->'
  ].join('\r\n\r\n');
  const guide = '[Trial data][]\n\n[trial data]: <series/测量 2.csv?view=table#row>\n';
  const entries = [
    ['markdown.md', main], ['figures/panel.png', image], ['data/main.csv', 'main'],
    ['protocol/guide.md', guide], ['protocol/series/测量 2.csv', 'trial'],
    ['private.csv', 'unused']
  ];
  const source = await unpackMineruArchive(file('paper.zip', archive(entries.map(([name, content]) => ({ name, content })))),
    file('expanded'), () => {});
  assert.equal(fs.existsSync(file('expanded/private.csv')), false);
  const embedded = readMineruMarkdown(source);
  const dataUrl = 'data:image/png;base64,' + image.toString('base64');
  assert.ok(embedded.includes('![Detector](' + dataUrl + ' "Panel A") and [download the original figure][PLOT]'));
  assert.ok(embedded.includes('![Detector\r\nresponse](' + dataUrl + ')'));

  const bundle = writeBundle(file(''), { sourceMode: 'mineru' }, [
    { name: 'Original', content: main }, { name: 'Reader', content: embedded }
  ], null, path.dirname(source));
  assert.deepEqual(bundle.missingAssetPaths, []);
  const moved = file('Moved supplement');
  fs.renameSync(bundle.folder, moved);
  const original = fs.readFileSync(path.join(moved, 'Original.md'), 'utf8');
  assert.equal(original, main.replaceAll('figures/panel.png', 'assets/source/figures/panel.png')
    .replace('data/main.csv', 'assets/source/data/main.csv')
    .replace('protocol/guide.md', 'assets/source/protocol/guide.md'));
  const reader = fs.readFileSync(path.join(moved, 'Reader.md'), 'utf8');
  const imagePath = reader.match(/!\[Detector\]\((assets\/[a-f0-9]+\.png) "Panel A"\)/)[1];
  assert.deepEqual(fs.readFileSync(path.join(moved, imagePath)), image);
  assert.equal(fs.readFileSync(path.join(moved, 'assets/source/protocol/guide.md'), 'utf8'), guide);
  assert.equal(fs.readFileSync(path.join(moved, 'assets/source/protocol/series/测量 2.csv'), 'utf8'), 'trial');
});

test('Escaped titles and angle-bracket destinations retain their files after ZIP import and bundle relocation', async t => {
  const file = fixture(t);
  const id = '5'.repeat(64);
  const { parseMarkdown } = await import('../src/markdownRendering.mjs');
  const link = text => parseMarkdown(text).children[0].children[0];
  const cases = [
    ['![Panel](figures/panel.png "Top \\"A\\" reading")', 'figures/panel.png'],
    ["[Table](tables/x.csv 'Authors\\' measurements')", 'tables/x.csv'],
    ['[Chart](tables/y.csv (Trial \\(A\\)))', 'tables/y.csv'],
    ['[Plot](<figures/Trial 1.csv> "Trial \\"A\\"")', 'figures/Trial 1.csv'],
    ['![Panel](<images/A&amp;B.png>)', 'images/A&B.png'],
    ['![Panel](<images/A\\(1\\).png>)', 'images/A(1).png'],
    ['[Data](<tables/α &amp; β.csv?run=2#rows>)', 'tables/α & β.csv'],
    ['[Literal](<data/A%252FB&amp;C.csv>)', 'data/A%2FB&C.csv']
  ];
  // Separate inputs ensure one complex destination cannot mask a missed case in another.
  for (const [index, [markdown, name]] of cases.entries()) {
    const bytes = Buffer.from('original file ' + index);
    const zip = file('case-' + index + '.zip', archive([
      { name: 'markdown.md', content: markdown }, { name, content: bytes, deflated: true }
    ]));
    const source = await unpackMineruArchive(zip, file('parse-' + index), () => {});
    assert.deepEqual(fs.readFileSync(path.join(path.dirname(source), name)), bytes, markdown);
    const saved = readMineruMarkdown(source);
    if (markdown.startsWith('!')) assert.ok(saved.includes('data:image/png;base64,' + bytes.toString('base64')), markdown);
    else assert.equal(saved, markdown);
    const mineruResourceId = keepMineruResult(file('.'), id, source, saved);
    const paper = { id, sourceMode: 'mineru', mineruMarkdown: saved, mineruResourceId };
    const restored = findPaperMineruMarkdown(file('.'), paper);
    const bundle = writeBundle(file('.'), paper, [
      { name: 'Original', content: markdown }, { name: 'Saved', content: saved }
    ], null, path.dirname(restored));
    assert.deepEqual(bundle.missingAssetPaths, []);
    const moved = file('moved-' + index);
    fs.renameSync(bundle.folder, moved);
    const original = link(markdown);
    for (const document of ['Original.md', 'Saved.md']) {
      const exported = link(fs.readFileSync(path.join(moved, document), 'utf8'));
      assert.equal(exported.title, original.title);
      assert.match(exported.url, /^assets\//);
      if (document === 'Original.md') assert.equal(decodeURIComponent(exported.url), 'assets/source/' + decodeURIComponent(original.url));
      const relative = decodeURIComponent(exported.url.split(/[?#]/)[0]);
      assert.deepEqual(fs.readFileSync(path.join(moved, relative)), bytes);
    }
  }
});

test('Escaped Markdown titles do not turn external or out-of-tree references into local attachments', async t => {
  const file = fixture(t);
  const markdown = ['https://example.org/current.csv', '%2Fcurrent.csv', '%5Ccurrent.csv',
    '%2e%2e%2fcurrent.csv', '%2e%2e%5ccurrent.csv', '&#47;current.csv', '&period;&period;/current.csv']
    .map(url => '[Data](<' + url + '> "Trial \\"A\\"")').join('\n\n');
  const source = await unpackMineruArchive(file('external.zip', archive([
    { name: 'markdown.md', content: markdown }, { name: 'current.csv', content: 'not part of the paper' }
  ])), file('parse'), () => {});
  assert.equal(fs.existsSync(file('parse/current.csv')), false);
  const bundle = writeBundle(file('.'), { sourceMode: 'mineru' }, [{ name: 'Original', content: markdown }], null, path.dirname(source));
  assert.equal(bundle.assets, 0);
  assert.equal(fs.readFileSync(path.join(bundle.folder, 'Original.md'), 'utf8'), markdown);
});

test('MinerU ZIP skips oversized optional files and removes an attachment interrupted during extraction', async t => {
  const file = fixture(t);
  const markdown = '[Too large](large.bin) and [Data](data/result.csv)';
  const zip = file('parser.zip', archive([
    { name: 'markdown.md', content: markdown },
    { name: 'large.bin', content: 'declared too large', deflated: true, uncompressedSize: 256 * 1024 * 1024 + 1 },
    { name: 'data/result.csv', content: Buffer.alloc(512 * 1024, 0x61) }
  ]));
  const cancelledFile = file('cancelled/data/result.csv');
  const cancelled = new Error('Parsing cancelled');
  let interrupted = false;
  await assert.rejects(unpackMineruArchive(zip, file('cancelled'), () => {
    interrupted ||= fs.existsSync(cancelledFile) && fs.statSync(cancelledFile).size > 0;
    if (interrupted) throw cancelled;
  }), error => error === cancelled);
  assert.equal(fs.existsSync(cancelledFile), false);
  const source = await unpackMineruArchive(zip, file('retry'), () => {});
  assert.equal(fs.readFileSync(source, 'utf8'), markdown);
  assert.equal(fs.existsSync(file('retry/large.bin')), false);
  assert.equal(fs.statSync(file('retry/data/result.csv')).size, 512 * 1024);
});

test('UTF-16 Markdown links retain their nested instrument data from a parser ZIP', async t => {
  const file = fixture(t);
  const protocol = Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from('# 光源协议\n\n[Calibration](calibration.json)', 'utf16le').swap16()]);
  const main = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('[Protocol](data/protocol.md)', 'utf16le')]);
  const data = Buffer.from('{"wavelength_nm":532,"channel":"校准 α"}', 'utf8');
  const zip = file('spectrometer.zip', archive([{ name: 'markdown.md', content: main },
    { name: 'data/protocol.md', content: protocol }, { name: 'data/calibration.json', content: data }]));
  const markdown = await unpackMineruArchive(zip, file('library'), () => {});
  assert.match(readMineruMarkdown(markdown), /\[Protocol\]/);
  assert.deepEqual(fs.readFileSync(file('library/data/protocol.md')), protocol);
  assert.deepEqual(fs.readFileSync(file('library/data/calibration.json')), data);
});

test('MinerU ZIP refuses archive paths outside staging and ambiguous primary Markdown', async t => {
  const file = fixture(t);
  const escaped = file('escaped.zip', archive([
    { name: 'markdown.md', content: '# Main' },
    { name: '../outside.txt', content: 'must not be written' }
  ]));
  await assert.rejects(unpackMineruArchive(escaped, file('escaped'), () => {}), /invalid relative path/);
  assert.equal(fs.existsSync(file('outside.txt')), false);
  const duplicate = file('duplicate.zip', archive([
    { name: 'markdown.md', content: '# Main' },
    { name: 'Markdown.md', content: '# Other main' }
  ]));
  await assert.rejects(unpackMineruArchive(duplicate, file('duplicate'), () => {}), /without a unique Markdown file/);
  assert.equal(fs.existsSync(file('duplicate')), false);
});

test('MinerU selects the main Markdown over notes, fragments, hidden files and empty outputs', t => {
  const file = fixture(t);
  file('output/00-README.md', 'Auxiliary parse information'.repeat(50));
  file('output/parts/page-1.md', 'An individual page.');
  file('output/.temporary/paper.md', 'An incomplete hidden file.'.repeat(50));
  file('output/empty/paper.md', '');
  const full = file('output/parts/full_content.md', 'A combined output from an older parser.');
  const main = file('output/paper/auto/PAPER.MD', 'The primary output.');
  assert.equal(findMineruMarkdown(file('output'), 'paper'), main);
  fs.unlinkSync(main);
  assert.equal(findMineruMarkdown(file('output'), 'paper'), full);
  fs.unlinkSync(full);
  assert.equal(findMineruMarkdown(file('output'), 'paper'), file('output/00-README.md'));
  assert.equal(findMineruMarkdown(file('missing'), 'paper'), null);
});

test('MinerU figure loading tolerates literal percent signs and keeps unavailable links intact', t => {
  const file = fixture(t);
  file('output/images/figure 1.png', 'first figure');
  file('output/images/95% confidence.png', 'second figure');
  file('elsewhere.png', 'outside the export');
  const markdown = file('output/paper.md', [
    'Readable extracted body text.',
    '![First](images/figure%201.png)',
    '![Second](<images/95% confidence.png>)',
    `<table><tr><td><img alt="Signal > 95%" data-src="images/not-found.jpg" SRC = 'images/figure%201.png?mode=preview'></td></tr></table>`,
    '<img src=images/figure%201.png alt="Unquoted source">',
    '[Supporting data](images/figure%201.png)',
    '```html\n<img src="images/figure%201.png">\n```',
    '`<img src="images/figure%201.png">`',
    'Literal backtick ` before a new paragraph.',
    '',
    '[![Linked figure](images/figure%201.png)](https://example.org/figure) and an unrelated ` mark.',
    '<img-widget src="images/figure%201.png">',
    '![Unavailable](images/not-found.jpg)',
    '![Outside](../elsewhere.png)'
  ].join('\n'));
  const content = readMineruMarkdown(markdown);
  assert.ok(content.includes(`![First](data:image/png;base64,${Buffer.from('first figure').toString('base64')})`));
  assert.ok(content.includes(`![Second](<data:image/png;base64,${Buffer.from('second figure').toString('base64')}>)`));
  const first = `data:image/png;base64,${Buffer.from('first figure').toString('base64')}`;
  assert.ok(content.includes(`data-src="images/not-found.jpg" SRC = '${first}'`));
  assert.ok(content.includes(`<img src="${first}" alt="Unquoted source">`));
  assert.ok(content.includes('[Supporting data](images/figure%201.png)'));
  assert.ok(content.includes('```html\n<img src="images/figure%201.png">\n```'));
  assert.ok(content.includes('`<img src="images/figure%201.png">`'));
  assert.ok(content.includes(`[![Linked figure](${first})](https://example.org/figure)`));
  assert.ok(content.includes('<img-widget src="images/figure%201.png">'));
  assert.ok(content.includes('![Unavailable](images/not-found.jpg)'));
  assert.ok(content.includes('![Outside](../elsewhere.png)'));
  assert.ok(content.startsWith('Readable extracted body text.'));
});

test('page hints accept the companion 4.x structure or 3.x content list and keep the original page index', t => {
  const file = fixture(t);
  const markdown = file('paper.md', '# Document');
  file('structured_content.json', JSON.stringify({ pages: [
    { page_idx: 4, blocks: [{ content: 'Title', captions: [{ content: 'Figure caption' }] }, null, { type: 'text', content: 'A passage' }] },
    { page_idx: 5, blocks: [{ type: 'text', content: 'continues here.', continues_prev: true }] },
    { page_idx: -1, blocks: [{ content: 'Invalid page' }] },
    { page_idx: '5', blocks: [{ content: 'Invalid type' }] }
  ] }));
  assert.deepEqual(readMineruPageHints(markdown), [{ page: 5, text: 'Title' }, { page: 5, text: 'Figure caption' },
    { page: 5, text: 'A passage' }, { page: 6, text: 'continues here.' }, { page: 5, endPage: 6, text: 'A passage continues here.' }]);
  file('structured_content.json', '{invalid');
  file('other_content_list.json', JSON.stringify([{ page_idx: 1, text: 'A different extraction.' }]));
  assert.deepEqual(readMineruPageHints(markdown), []);
  file('paper_content_list.json', JSON.stringify([{ page_idx: 7, text: 'Legacy source.', list_items: ['A list item'] }]));
  assert.deepEqual(readMineruPageHints(markdown), [{ page: 8, text: 'Legacy source.' }, { page: 8, text: 'A list item' }]);
});

test('saved MinerU generations keep their own attachments and page hints even with identical Markdown', t => {
  const file = fixture(t);
  const id = 'a'.repeat(64);
  const markdown = '# A paper\n\nRead the [measurements](tables/result.csv#rows).';
  const old = file('pipeline/paper/auto/paper.md', markdown);
  file('pipeline/paper/auto/tables/result.csv', 'previous bytes');
  file('pipeline/paper/auto/paper_content_list.json', '[{"page_idx":1,"text":"A paper"}]');
  const latest = file('kit/paper.md', markdown);
  file('kit/tables/result.csv', 'current bytes');
  file('kit/structured_content.json', '{"pages":[{"page_idx":4,"blocks":[{"content":"A paper"}]}]}');
  const oldId = keepMineruResult(file(''), id, old, markdown);
  const currentId = keepMineruResult(file(''), id, latest, markdown);
  const paper = { id, mineruMarkdown: markdown };
  const previous = findPaperMineruMarkdown(file(''), { ...paper, mineruResourceId: oldId });
  const current = findPaperMineruMarkdown(file(''), { ...paper, mineruResourceId: currentId });
  assert.notEqual(previous, current);
  assert.equal(fs.readFileSync(path.join(path.dirname(previous), 'tables/result.csv'), 'utf8'), 'previous bytes');
  assert.equal(fs.readFileSync(path.join(path.dirname(current), 'tables/result.csv'), 'utf8'), 'current bytes');
  assert.equal(readMineruPageHints(previous)[0].page, 2);
  assert.equal(readMineruPageHints(current)[0].page, 5);
  assert.equal(findPaperMineruMarkdown(file(''), { ...paper, id: 'b'.repeat(64), mineruResourceId: currentId }), null);
  assert.equal(findPaperMineruMarkdown(file(''), { ...paper, mineruMarkdown: 'Different paper', mineruResourceId: currentId }), null);
  fs.appendFileSync(current, ' changed');
  assert.equal(findPaperMineruMarkdown(file(''), { ...paper, mineruResourceId: currentId }), null);
  removeMineruResult(file(''), currentId);
  assert.equal(fs.existsSync(path.dirname(current)), false);
  assert.equal(findPaperMineruMarkdown(file(''), { ...paper, mineruResourceId: oldId }), previous);
});

test('earlier workspaces that embedded images inside code still resolve only their own archived document', t => {
  const file = fixture(t), id = '7'.repeat(64);
  const original = '# Attachment guide\n\n    ![Example](figures/sample.png)\n\n![Actual](figures/sample.png)';
  const first = file('mineru/' + id + '/first/paper.md', original);
  const bytes = Buffer.from('old captured figure');
  file('mineru/' + id + '/first/figures/sample.png', bytes);
  const inline = 'data:image/png;base64,' + bytes.toString('base64');
  const old = { id, mineruMarkdown: original.replaceAll('figures/sample.png', inline) };
  assert.equal(findPaperMineruMarkdown(file(''), old), first);
  const other = 'mineru/' + id + '/other/';
  file(other + 'paper.md', original);
  file(other + 'figures/sample.png', 'different figure');
  assert.equal(findPaperMineruMarkdown(file(''), old), first);
  file(other + 'figures/sample.png', bytes);
  assert.equal(findPaperMineruMarkdown(file(''), old), null);
});

test('legacy MinerU assets require a unique match with the saved Markdown', t => {
  const file = fixture(t);
  const id = 'c'.repeat(64);
  const old = file(`mineru/${id}/pipeline/paper.md`, '# An older and longer extraction\n'.repeat(20));
  const markdown = '# Current text\n\n![Preview](images/preview.png)';
  const current = file(`mineru/${id}/kit/paper.md`, markdown);
  file(`mineru/${id}/kit/images/preview.png`, 'current image');
  const paper = { id, mineruMarkdown: readMineruMarkdown(current) };
  assert.equal(findMineruMarkdown(file(`mineru/${id}`), 'paper'), old);
  assert.equal(findPaperMineruMarkdown(file(''), paper), current);
  assert.equal(findPaperMineruMarkdown(file(''), { ...paper, mineruResourceId: null }), null);
  assert.equal(findPaperMineruMarkdown(file(''), { ...paper, mineruResourceId: '../kit' }), null);
  file(`mineru/${id}/older-kit/paper.md`, markdown);
  file(`mineru/${id}/older-kit/images/preview.png`, 'current image');
  assert.equal(findPaperMineruMarkdown(file(''), paper), null);
});
