const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { _electron: electron } = require('playwright-core');
const { defaults } = require('../electron/storage.cjs');
const { openWorkspaceView } = require('./sidebar-controls.cjs');

async function run() {
  const root = path.resolve(__dirname, '..');
  const artifacts = path.join(root, 'test-artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const dir = fs.mkdtempSync(path.join(artifacts, 'markdown-navigation-'));
  const panel = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, 'mac-parity/tabbed/images/page_2_chart_5.jpg')).toString('base64');
  const markdown = [
    fs.readFileSync(path.join(__dirname, 'mac-parity', 'markdown-navigation.md'), 'utf8'),
    '[Water](#h-2-o-吸收-1) · [Legacy](#h2o-吸收-1) · [Estimator](#model-x_1)',
    '## H<sub>2</sub>O 吸收', 'Sample A', '## H<sub>2</sub>O 吸收', 'Sample B',
    '## Model $x_1$', '![Panel A](' + panel + ') ![图 B](' + panel + ')'
  ].join('\n\n');
  const { parsedMarkdownBlocks } = await import('../src/academicMarkdown.mjs');
  const blocks = parsedMarkdownBlocks(markdown).map(block => ({
    ...block, translation: block.text, translationMarkdown: block.sourceMarkdown, status: 'ok'
  }));
  const id = createHash('sha256').update(markdown).digest('hex');
  const paper = { id, type: 'text', name: 'Workshop notes', sourceMode: 'mineru', mineruMarkdown: markdown, mineruBlocks: blocks, blocks, connectedTranslation: markdown,
    position: { tab: 'Paper', block: 1, displayMode: 'bilingual' }, updatedAt: new Date().toISOString() };
  fs.mkdirSync(path.join(dir, 'papers'));
  fs.writeFileSync(path.join(dir, 'papers', id + '.json'), JSON.stringify(paper));
  fs.writeFileSync(path.join(dir, 'last-paper.json'), JSON.stringify({ id }));
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ ...defaults, onboardingCompletedVersion: 1, autoCheckUpdates: false, ollamaBaseURL: 'http://127.0.0.1:9' }));
  const cases = process.env.PAPERBRIDGE_MAC_REFERENCE
    ? JSON.parse(fs.readFileSync(process.env.PAPERBRIDGE_MAC_REFERENCE, 'utf8')).markdownNavigation
    : [{ label: 'Second results table', id: 'results-2', heading: 'Results' }, { label: 'Résumé', id: 'résumé-结果', heading: 'Résumé 结果!' }, { label: 'Appendix', id: 'section', heading: '!!!' }];
  assert.equal(cases.length, 3);
  const executablePath = process.env.PAPERBRIDGE_TEST_EXECUTABLE;
  const open = () => electron.launch({ cwd: root, ...(executablePath && { executablePath }),
    args: [...(executablePath ? [] : ['.']), '--user-data-dir=' + path.join(dir, 'profile')],
    env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: dir } });
  async function closeWindow(instance) {
    const closed = instance.waitForEvent('close', { timeout: 15000 });
    await instance.evaluate(({ BrowserWindow }) => { setImmediate(() => BrowserWindow.getAllWindows()[0].close()); });
    await closed;
  }
  let app = await open();
  try {
    let page = await app.firstWindow();
    await page.locator('.document-preview').waitFor();
    await page.waitForFunction(() => document.querySelector('.main-scroll')?.getAttribute('aria-busy') === 'false');
    const scroll = () => page.locator('.main-scroll').evaluate(host => host.scrollTop);
    const figures = page.locator('.document-preview figure');
    assert.deepEqual(await figures.locator('figcaption').allTextContents(), ['Panel A', '图 B']);
    await page.waitForFunction(() => {
      const images = document.querySelectorAll('.document-preview figure img');
      return images.length === 2 && [...images].every(image => image.naturalWidth);
    });
    for (const side of ['source', 'translation']) {
      const passages = page.locator(`.document-preview [data-paper-kind="${side}"]`);
      for (const label of ['Water', 'Legacy', 'Estimator']) {
        await passages.getByRole('link', { name: label, exact: true }).press('Enter');
        const heading = label === 'Estimator' ? passages.locator('h2:has(.katex)') : passages.locator('h2:has(sub)').last();
        assert.equal(await heading.evaluate(element => document.activeElement === element), true, side + ' ' + label);
      }
      for (const { label, id: fragment, heading } of cases) {
        const link = passages.getByRole('link', { name: label, exact: true });
        assert.equal(decodeURIComponent((await link.getAttribute('href')).slice(1)), fragment);
        await link.focus();
        await link.press('Enter');
        const target = passages.getByRole('heading', { name: heading, exact: true }).last();
        await target.evaluate(node => {
          if (document.activeElement !== node) throw Error('Did not focus the correct heading in the selected language');
          const viewport = document.querySelector('.main-scroll').getBoundingClientRect(), bounds = node.getBoundingClientRect();
          if (bounds.bottom <= viewport.top || bounds.top >= viewport.bottom) throw Error('The heading is outside the reading viewport');
        });
      }
    }
    const finalScroll = await scroll();
    assert.ok(finalScroll > 100);
    await closeWindow(app);
    app = null;
    const stored = JSON.parse(fs.readFileSync(path.join(dir, 'papers', id + '.json'), 'utf8'));
    assert.ok(Math.abs((stored.position.scrollByTab?.Paper ?? -1) - finalScroll) < 3, 'Closing immediately after the link must save its destination');
    app = await open(); page = await app.firstWindow();
    await page.locator('.document-preview').waitFor();
    await page.waitForFunction(() => document.querySelector('.main-scroll')?.getAttribute('aria-busy') === 'false');
    await page.waitForFunction(value => Math.abs(document.querySelector('.main-scroll').scrollTop - value) < 4, finalScroll, { timeout: 10000 });
    if (process.argv.includes('--reflow')) {
      const heading = process.env.PAPERBRIDGE_MAC_REFERENCE ? cases[0].restoredAfterReflow : 'Results';
      assert.ok(heading, 'Expected the reflow result from the native Mac preview');
      const target = () => page.locator('.document-preview [data-paper-kind="translation"]').getByRole('heading', { name: heading, exact: true }).last();
      const offset = () => target().evaluate(node => node.getBoundingClientRect().top - document.querySelector('.main-scroll').getBoundingClientRect().top);
      await target().evaluate(node => node.scrollIntoView({ block: 'start', behavior: 'instant' }));
      const beforeOffset = await offset(), beforeY = await scroll();
      assert.ok(Math.abs(beforeOffset) < 3);
      await closeWindow(app); app = null;
      const settingsFile = path.join(dir, 'settings.json');
      const settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
      fs.writeFileSync(settingsFile, JSON.stringify({ ...settings, fontSize: 27, readingWidth: 560 }));
      app = await open(); page = await app.firstWindow();
      await target().waitFor();
      await page.waitForFunction(() => document.querySelector('.main-scroll')?.getAttribute('aria-busy') === 'false');
      assert.ok(Math.abs(await offset() - beforeOffset) < 3, 'The same translated heading must return to its previous place in the viewport');
      assert.ok(Math.abs(await scroll() - beforeY) > 10, 'The new text geometry must require a different scroll position');
    }
    if (process.argv.includes('--modes')) {
      const positions = new Map();
      const native = process.env.PAPERBRIDGE_MAC_REFERENCE && JSON.parse(fs.readFileSync(process.env.PAPERBRIDGE_MAC_REFERENCE, 'utf8'));
      const nativeModes = native ? native.savedPreviewHeadings : { sourceOnly: 'Results', translationOnly: 'Résumé 结果!', bilingual: '!!!' };
      assert.ok(nativeModes, 'Expected the three saved preview modes from the Mac workspace');
      async function showMode(mode) {
        await page.getByLabel('Paper display mode').selectOption(mode);
        await page.locator('.paper-mode-' + mode).waitFor();
        await page.waitForFunction(() => document.querySelector('.main-scroll')?.getAttribute('aria-busy') === 'false');
      }
      for (const [macMode, mode] of [['sourceOnly', 'source'], ['translationOnly', 'translation'], ['bilingual', 'bilingual']]) {
        const { label } = cases.find(item => item.heading === nativeModes[macMode]);
        await showMode(mode);
        const side = mode === 'bilingual' ? 'translation' : mode;
        await page.locator('[data-paper-kind="' + side + '"]').getByRole('link', { name: label, exact: true }).press('Enter');
        positions.set(mode, await scroll());
      }
      assert.equal(new Set(positions.values()).size, 3);
      for (const [mode, y] of positions) {
        await showMode(mode);
        assert.ok(Math.abs(await scroll() - y) < 4, mode + ' must keep its own reading position');
      }
      await closeWindow(app); app = null;
      app = await open(); page = await app.firstWindow();
      for (const [mode, y] of positions) {
        await showMode(mode);
        assert.ok(Math.abs(await scroll() - y) < 4, mode + ' must recover its position after restart');
      }
    }
    if (process.argv.includes('--table')) {
      const reference = process.env.PAPERBRIDGE_MAC_REFERENCE && JSON.parse(fs.readFileSync(process.env.PAPERBRIDGE_MAC_REFERENCE, 'utf8'));
      const cellText = reference ? reference.markdownTableCell : 'Cooling trace';
      assert.equal(cellText, 'Cooling trace');
      const cell = () => page.getByRole('cell', { name: cellText, exact: true }).first();
      const offset = () => cell().evaluate(node => node.getBoundingClientRect().top - document.querySelector('.main-scroll').getBoundingClientRect().top);
      await cell().evaluate(node => {
        node.scrollIntoView({ block: 'start', behavior: 'instant' });
        document.querySelector('.main-scroll').scrollTop += 4;
      });
      const before = await offset();
      assert.ok(Math.abs(before + 4) < 2);
      const oldY = await scroll();
      await closeWindow(app); app = null;
      const settingsFile = path.join(dir, 'settings.json');
      const old = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
      const enlarge = old.fontSize !== 27;
      fs.writeFileSync(settingsFile, JSON.stringify({ ...old, fontSize: enlarge ? 27 : 15, readingWidth: enlarge ? 560 : 900 }));
      app = await open(); page = await app.firstWindow();
      await cell().waitFor();
      await page.waitForFunction(() => document.querySelector('.main-scroll')?.getAttribute('aria-busy') === 'false');
      assert.ok(Math.abs(await offset() - before) < 3, 'The same table cell must return to its saved height after reflow (offset ' + await offset() + ', expected ' + before + ')');
      assert.ok(Math.abs(await scroll() - oldY) > 10, 'The table fixture must change layout');
    }
    if (process.argv.includes('--full-table')) {
      await openWorkspaceView(page, 'Full Translation');
      const cell = () => page.locator('[data-view-scope="fullTranslation"]').getByRole('cell', { name: '69.3 Ω', exact: true });
      const align = node => {
        const host = document.querySelector('.main-scroll'), table = node.closest('table');
        const cellBox = node.getBoundingClientRect(), tableBox = table.getBoundingClientRect();
        host.scrollTop += cellBox.top - host.getBoundingClientRect().top + 5;
        table.scrollLeft += cellBox.left - tableBox.left + 8;
      };
      const coordinates = node => {
        const table = node.closest('table'), box = node.getBoundingClientRect();
        return { y: box.top - document.querySelector('.main-scroll').getBoundingClientRect().top,
          x: box.left - table.getBoundingClientRect().left, scrollLeft: table.scrollLeft, range: table.scrollWidth - table.clientWidth };
      };
      await cell().evaluate(align);
      const before = await cell().evaluate(coordinates);
      assert.ok(Math.abs(before.y + 5) < 2 && before.scrollLeft > 100 && Math.abs(before.x + 8) < 2, JSON.stringify(before));
      await closeWindow(app); app = null;
      const file = path.join(dir, 'settings.json'), settings = JSON.parse(fs.readFileSync(file, 'utf8'));
      fs.writeFileSync(file, JSON.stringify({ ...settings, fontSize: settings.fontSize === 23 ? 17 : 23, readingWidth: 590 }));
      app = await open(); page = await app.firstWindow();
      await cell().waitFor();
      await page.waitForFunction(() => document.querySelector('.main-scroll')?.getAttribute('aria-busy') === 'false');
      const after = await cell().evaluate(coordinates);
      assert.ok(Math.abs(after.y - before.y) < 3 && Math.abs(after.x - before.x) < 3,
        'Restoring the full translation must keep the same row and visible column: ' + JSON.stringify({ before, after }));
    }
    await openWorkspaceView(page, 'Paper');
    const show = page.getByRole('button', { name: 'Show Research Inspector', exact: true });
    if (await show.isVisible()) await show.click();
    const caption = page.locator('.document-preview figure figcaption').last();
    await caption.scrollIntoViewIfNeeded();
    await caption.evaluate(node => {
      const range = document.createRange();
      range.selectNodeContents(node);
      getSelection().removeAllRanges(); getSelection().addRange(range);
      node.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    const note = 'Verify the second panel.';
    await page.locator('.inspector textarea').fill(note);
    await page.getByRole('button', { name: 'Save note', exact: true }).click();
    await closeWindow(app); app = await open(); page = await app.firstWindow();
    await page.locator('.annotation-row').filter({ hasText: note }).locator('.annotation-navigate').click();
    await page.waitForFunction(() => getSelection().toString() === '图 B');
    assert.equal(await page.locator('.inspector textarea').inputValue(), note);
    console.log(JSON.stringify({ fullTable: process.argv.includes('--full-table'), table: process.argv.includes('--table'), jumps: (cases.length + 3) * 2, captionRestored: true, scrollRestored: true, modes: process.argv.includes('--modes'), reflow: process.argv.includes('--reflow'), native: Boolean(process.env.PAPERBRIDGE_MAC_REFERENCE) }));
  } finally { await app?.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
