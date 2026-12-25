const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { defaults } = require('../electron/storage.cjs');
const { launchTestReader } = require('./launch-test-reader.cjs');

async function run() {
  const cwd = path.resolve(__dirname, '..');
  const artifacts = path.join(cwd, 'test-artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const workspace = fs.mkdtempSync(path.join(artifacts, 'markdown-interaction-'));
  const id = 'e'.repeat(64);
  const file = path.join(workspace, 'papers', id + '.json');
  const image = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, 'mac-parity/tabbed/images/page_2_chart_5.jpg')).toString('base64');
  const { parsedMarkdownBlocks } = await import('../src/academicMarkdown.mjs');
  const markdown = ['First passage.', '![](' + image + ')', 'Last passage.'].join('\n\n');
  const blocks = parsedMarkdownBlocks(markdown);
  const duplicate = 'A 🧬 gene then gene';
  const body = 'Study result with the term gene. ' + 'Evidence. '.repeat(16);
  const paragraphs = Array.from({ length: 1000 }, (_, i) => i === 1 || i === 2 ? duplicate : i + '. ' + body);
  // An ordered list would be a single Markdown block.
  const draft = paragraphs.map(value => value === duplicate ? value : 'Study ' + value).join('\n\n');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ id, name: 'Markdown interaction', type: 'text',
    sourceMode: 'mineru', mineruMarkdown: markdown, mineruBlocks: blocks, blocks, inspectorOpen: true,
    connectedTranslation: draft, position: { tab: 'Full Translation', block: 1, displayMode: 'bilingual' } }));
  fs.writeFileSync(path.join(workspace, 'last-paper.json'), JSON.stringify({ id }));
  fs.writeFileSync(path.join(workspace, 'settings.json'), JSON.stringify({ ...defaults,
    onboardingCompletedVersion: 1, autoCheckUpdates: false, ollamaBaseURL: 'http://127.0.0.1:9' }));

  let app, page;
  const ready = () => page.locator('.main-scroll[aria-busy="false"] .document-preview').waitFor();
  const open = async () => {
    app = await launchTestReader({ cwd, env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: workspace } });
    page = await app.firstWindow();
    page.setDefaultTimeout(18000);
    await page.setViewportSize({ width: 1500, height: 860 });
    await ready();
  };
  const button = name => page.getByRole('button', { name, exact: true });
  const verifyPosition = async delta => {
    const expected = await page.evaluate(delta => {
      const host = document.querySelector('.main-scroll');
      if (!delta) host.scrollTop = host.scrollHeight;
      else host.scrollTop += delta;
      const top = host.getBoundingClientRect().top;
      const index = window.previewProbe.nodes.findIndex(node => window.previewProbe.rect.call(node).bottom > top + 1);
      return { index, scrollTop: host.scrollTop };
    }, delta);
    const deadline = Date.now() + 12000;
    let saved;
    while (Date.now() < deadline) {
      try { saved = JSON.parse(fs.readFileSync(file, 'utf8')).position.fullTranslationAnchor; }
      catch { /* A workspace save can replace the file between reads. */ }
      if (saved?.scrollTop === expected.scrollTop && saved.index === expected.index) break;
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    assert.deepEqual({ index: saved?.index, scrollTop: saved?.scrollTop }, expected, 'Persisted position must match the live layout');
    return expected;
  };

  try {
    await open();
    const full = page.locator('[data-view-scope="fullTranslation"]');
    assert.equal(await full.locator('p').count(), 1000);
    await full.evaluate(article => {
      const node = article.querySelectorAll('p')[2].firstChild;
      const range = document.createRange();
      range.setStart(node, node.length - 4);
      range.setEnd(node, node.length);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      node.parentElement.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    await page.locator('.inspector textarea').fill('Second duplicate, last gene');
    await button('Save note').click();
    await page.waitForFunction(async id => (await window.paperBridge.loadPaper(id)).viewNotes?.length === 1, id);
    await full.evaluate(article => {
      const nodes = [...article.querySelectorAll('p')];
      const rect = Element.prototype.getBoundingClientRect;
      const scan = article.querySelectorAll;
      const probe = window.previewProbe = { nodes, rect, scans: 0, rects: 0 };
      article.querySelectorAll = function (...args) { probe.scans++; return scan.apply(this, args); };
      for (const node of nodes) node.getBoundingClientRect = function () { probe.rects++; return rect.call(node); };
    });
    const end = await verifyPosition(0);
    assert.ok(end.index > 900);
    await page.evaluate(() => { window.previewProbe.rects = 0; });
    for (let i = 0; i < 10; i++) await verifyPosition(-80);
    const work = await page.evaluate(() => ({ rects: window.previewProbe.rects, scans: window.previewProbe.scans }));
    assert.ok(work.rects <= 20 && work.scans <= 2, 'Backscroll must reuse the measured preview ' + JSON.stringify(work));
    await page.evaluate(() => { window.previewProbe.nodes[0].style.height = '900px'; });
    const saved = await verifyPosition(-90);
    // Delay the Paper preview until after the Full Translation has remounted.
    await page.evaluate(() => {
      const complete = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'complete');
      const decode = HTMLImageElement.prototype.decode;
      Object.defineProperty(HTMLImageElement.prototype, 'complete', { configurable: true, get() {
        return this.closest('[data-view-scope="paperArticle"]') ? false : complete.get.call(this);
      } });
      HTMLImageElement.prototype.decode = function () {
        if (!this.closest('[data-view-scope="paperArticle"]')) return decode.call(this);
        return new Promise(resolve => { window.releasePaper = resolve; });
      };
    });
    await button('Paper').click();
    await page.waitForFunction(() => typeof window.releasePaper === 'function');
    await button('Full Translation').click();
    await ready();
    const before = await page.locator('.main-scroll').evaluate(host => host.scrollTop);
    assert.ok(before > 0 && saved.index > 900, JSON.stringify({ before, saved }));
    await page.evaluate(async () => {
      window.releasePaper();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    assert.equal(await page.locator('.main-scroll').evaluate(host => host.scrollTop), before);
    await app.close();
    app = null;
    const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(stored.viewNotes[0].renderedAnchor.passage.ordinal, 1);
    stored.connectedTranslation = 'Preface inserted later.\n\n' + stored.connectedTranslation;
    fs.writeFileSync(file, JSON.stringify(stored));
    await open();
    await page.locator('.annotation-row').filter({ hasText: 'Second duplicate, last gene' }).locator('.annotation-navigate').click();
    await page.waitForFunction(() => {
      const selected = getSelection();
      const paragraph = document.querySelectorAll('[data-view-scope="fullTranslation"] p')[3];
      return paragraph && selected.toString() === 'gene' && selected.anchorNode === paragraph.firstChild &&
        selected.anchorOffset === paragraph.textContent.lastIndexOf('gene');
    });
    console.log(JSON.stringify({ passed: true, paragraphs: 1000, backscroll: work, duplicate: 'second', detachedPreview: 'ignored' }));
  } catch (error) {
    await page?.screenshot({ path: path.join(workspace, 'failure.png') }).catch(() => {});
    throw error;
  } finally { await app?.close().catch(() => {}); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
