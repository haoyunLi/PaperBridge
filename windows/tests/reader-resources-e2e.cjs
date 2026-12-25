const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { defaults } = require('../electron/storage.cjs');
const { launchTestReader } = require('./launch-test-reader.cjs');
const { selectText } = require('./select-passage.cjs');

async function run() {
  const cwd = path.resolve(__dirname, '..');
  const artifacts = path.join(cwd, 'test-artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const workspace = fs.mkdtempSync(path.join(artifacts, 'reader-resources-'));
  const { parsedMarkdownBlocks } = await import('../src/academicMarkdown.mjs');
  const panel = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, 'mac-parity/tabbed/images/page_2_chart_5.jpg')).toString('base64');
  const context = Array.from({ length: 7 }, (_, i) => 'Background paragraph ' + i + '. This block should stay outside filtered results.');
  const markdown = [
    'Compare Fig. 2a, Table S1, Eq. (3), and equation S9 with Fig. 2. Figure 5 is ambiguous.',
    '再看图2、表S1和公式（3），以及公式S9。',
    ...context, '![](' + panel + ')', 'Figure 2. Response to light.',
    'Table S1: Counts.', '<table><tr><td>45</td></tr></table>',
    '$$ x+y=z \\tag{3} $$', '$$ a=b \\tag*{S9} $$',
    '![Figure 5](one.png)', '![图5](two.png)', ...context
  ].join('\n\n');
  const blocks = parsedMarkdownBlocks(markdown);
  Object.assign(blocks[0], { status: 'ok', translation: '仅译文模式也能前往图表。' });
  const id = createHash('sha256').update(markdown).digest('hex');
  const paper = { id, type: 'text', name: 'Resources', sourceMode: 'mineru', mineruMarkdown: markdown,
    mineruBlocks: blocks, blocks, selectedParagraphID: 1, inspectorOpen: true,
    position: { tab: 'Reader', block: 1, displayMode: 'source' }, updatedAt: new Date().toISOString() };
  const file = path.join(workspace, 'papers', id + '.json');
  fs.mkdirSync(path.dirname(file));
  fs.writeFileSync(file, JSON.stringify(paper));
  fs.writeFileSync(path.join(workspace, 'last-paper.json'), JSON.stringify({ id }));
  fs.writeFileSync(path.join(workspace, 'settings.json'), JSON.stringify({ ...defaults,
    onboardingCompletedVersion: 1, autoCheckUpdates: false, ollamaBaseURL: 'http://127.0.0.1:9' }));

  let app, page;
  async function open() {
    app = await launchTestReader({ cwd, env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: workspace } });
    page = await app.firstWindow();
    page.setDefaultTimeout(15000);
    await page.setViewportSize({ width: 1450, height: 840 });
    await ready();
  }
  const ready = () => page.locator('.main-scroll[aria-busy="false"] .reader-list').waitFor();
  const back = async () => {
    await page.getByRole('button', { name: 'Back to previous reading location' }).click();
    await ready();
  };
  const links = index => page.locator('#block-' + index + ' .reader-resource-links');
  const resource = label => page.locator('.reader-resource-label').filter({ hasText: label });
  const inView = async label => {
    await page.waitForFunction(label => {
      const target = [...document.querySelectorAll('.reader-resource-label')].find(node => node.textContent === label);
      if (!target) return false;
      const bounds = target.getBoundingClientRect(), host = document.querySelector('.main-scroll').getBoundingClientRect();
      return bounds.top >= host.top && bounds.bottom <= host.bottom;
    }, label);
  };

  try {
    await open();
    for (const index of [1, 2]) {
      assert.deepEqual(await links(index).locator(':scope > button').allTextContents(), ['Figure 2', 'Table S1', 'More (2)']);
    }
    assert.equal(await resource('Figure 5').count(), 0);
    const quote = page.locator('.inspector-quote-text');
    await selectText(page, '#block-1 .source-text', 'Compare');
    await quote.filter({ hasText: 'Compare' }).waitFor();
    await links(1).getByRole('button', { name: 'Figure 2' }).click();
    await inView('Figure 2');
    assert.equal(await page.locator('#block-10 img').isVisible(), true);
    assert.equal(await quote.count(), 0);
    assert.equal(await page.evaluate(() => window.getSelection().toString()), '');
    await back();
    await quote.filter({ hasText: 'Compare' }).waitFor();
    assert.equal(await page.evaluate(() => window.getSelection().toString()), 'Compare');
    await page.getByRole('button', { name: 'Forward in reading history' }).click();
    await inView('Figure 2');
    assert.equal(await quote.count(), 0);
    await back();

    const search = page.getByPlaceholder('Search original or translation');
    await search.fill('S1');
    await page.locator('#block-10').waitFor({ state: 'detached' });
    const more = links(2).getByRole('button', { name: 'More (2)', exact: true });
    await more.focus();
    await page.keyboard.press('ArrowDown');
    const menu = links(2).getByRole('menu');
    await menu.waitFor();
    assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), ['Equation 3', 'Equation S9']);
    await page.waitForFunction(() => document.activeElement?.textContent === 'Equation 3');
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    await more.click();
    await menu.getByRole('menuitem', { name: 'Equation 3' }).click();
    await inView('Equation 3');
    assert.equal(await search.inputValue(), '');
    assert.equal(await page.locator('#block-14 .katex').first().isVisible(), true);
    await back();
    await page.waitForFunction(() => document.querySelector('.search')?.value === 'S1');
    await links(2).waitFor();
    assert.equal(await page.locator('.reader-list [aria-current=true]').getAttribute('id'), 'block-2',
      'Back restores the clicked match even when the keyboard cursor was on the first hit');
    assert.equal(await page.locator('.app').getAttribute('data-display-mode'), 'source');
    assert.equal(await resource('Equation 3').count(), 0);

    await search.fill('');
    await ready();
    await page.getByRole('radiogroup', { name: 'Reading mode' }).getByRole('radio', { name: 'Translation' }).check();
    await selectText(page, '#block-1 .translation-text', '仅译文');
    await quote.filter({ hasText: '仅译文' }).waitFor();
    await links(1).getByRole('button', { name: 'Table S1' }).click();
    await inView('Table S1');
    assert.equal(await page.locator('#block-13 table').isVisible(), true);
    await back();
    await quote.filter({ hasText: '仅译文' }).waitFor();
    assert.equal(await page.evaluate(() => window.getSelection().toString()), '仅译文');
    await page.getByRole('button', { name: 'Forward in reading history' }).click();
    await inView('Table S1');
    await ready();
    await app.close();
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(saved.position.displayMode, 'translation');
    assert.equal(saved.selectedParagraphID, 1);
    assert.equal('readerSelection' in saved.position, false);
    await open();
    await inView('Table S1');
    assert.equal(await page.locator('.inspector-quote-text').count(), 0);
    console.log('Reader resource links passed: bilingual references, ambiguity, 2 + More, keyboard, Back/Forward, selections, filtered search, translation-only and restart.');
  } catch (error) {
    await page?.screenshot({ path: path.join(artifacts, 'reader-resources-failure.png') }).catch(() => {});
    throw error;
  } finally {
    await app?.close().catch(() => {});
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
