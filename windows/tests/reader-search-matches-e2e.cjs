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
  const workspace = fs.mkdtempSync(path.join(artifacts, 'reader-search-matches-'));
  const source = '📄 CAFE\u0301 / café / evidence.';
  const blocks = Array.from({ length: 22 }, (_, i) => ({
    id: i + 1, text: 'Control passage ' + i + '. ' + 'The measurements were repeated. '.repeat(6),
    translation: '对照段落 ' + i + '。' + '重复测量以降低误差。'.repeat(5), status: 'ok'
  }));
  Object.assign(blocks[0], { text: source, translation: '观察结果。' });
  Object.assign(blocks[1], { resource: true, text: 'Café chart', status: 'pending' });
  Object.assign(blocks[4], { translation: '阈值。', status: 'failed' });
  Object.assign(blocks[10], { text: source, translation: '证据和阈值。' });
  Object.assign(blocks[12], { text: 'A Café result.', translation: 'Café 结果。' });
  const id = createHash('sha256').update(JSON.stringify(blocks)).digest('hex');
  const paper = { id, type: 'text', name: 'Reader search', extraction: 'Pasted text', blocks,
    selectedParagraphID: 4, inspectorOpen: true, position: { tab: 'Reader', block: 1, displayMode: 'translation' },
    updatedAt: new Date().toISOString() };
  fs.mkdirSync(path.join(workspace, 'papers'));
  fs.writeFileSync(path.join(workspace, 'papers', id + '.json'), JSON.stringify(paper));
  fs.writeFileSync(path.join(workspace, 'last-paper.json'), JSON.stringify({ id }));
  fs.writeFileSync(path.join(workspace, 'settings.json'), JSON.stringify({ ...defaults,
    onboardingCompletedVersion: 1, autoCheckUpdates: false, ollamaBaseURL: 'http://127.0.0.1:9' }));

  let app, page;
  try {
    app = await launchTestReader({ cwd, env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: workspace } });
    page = await app.firstWindow();
    page.setDefaultTimeout(12000);
    await page.setViewportSize({ width: 1450, height: 810 });
    const ready = () => page.locator('.main-scroll[aria-busy="false"] .reader-list').waitFor();
    const search = page.getByPlaceholder('Search original or translation');
    const button = name => page.getByRole('button', { name, exact: true });
    const mode = name => page.getByRole('radiogroup', { name: 'Reading mode' }).getByRole('radio', { name, exact: true });
    const block = number => page.locator('#block-' + number);
    const current = async (id, label) => {
      await page.locator('.reader-search-results [role=status]').getByText(label, { exact: true }).waitFor();
      assert.equal(await page.locator('.reader-list [aria-current=true]').getAttribute('id'), 'block-' + id);
    };
    const marked = () => page.evaluate(() => [...(CSS.highlights.get('paperbridge-reader-search') || [])].map(range => range.toString()));
    const back = async () => { await button('Back to previous reading location').click(); await ready(); };
    const forward = async () => { await button('Forward in reading history').click(); await ready(); };
    await ready();
    const origin = await page.evaluate(() => {
      const host = document.querySelector('.main-scroll');
      host.scrollTop += document.querySelector('#block-7').getBoundingClientRect().top - host.getBoundingClientRect().top + 28;
      return host.scrollTop;
    });
    const query = '  CAFE\u0301  ';
    await search.fill(query);
    await current(1, '1 of 3 paragraphs');
    assert.equal(await mode('Translation').isChecked(), true);
    assert.equal(await block(1).locator('.source-text').isVisible(), true, 'reveal hidden source hits');
    assert.equal(await block(1).locator('.translation-text').isVisible(), true);
    assert.equal(await block(13).locator('.source-text').isVisible(), false, 'keep mode if the visible side also matches');
    assert.equal(await block(2).count(), 0, 'resources are not paragraph matches');
    assert.deepEqual(await marked(), ['CAFE\u0301', 'café', 'CAFE\u0301', 'café', 'Café']);
    await page.screenshot({ path: path.join(workspace, 'desktop.png') });
    await search.press('Control+Shift+g');
    await current(13, '3 of 3 paragraphs');
    await search.press('Control+g');
    await current(1, '1 of 3 paragraphs');
    await search.press('Enter');
    await current(11, '2 of 3 paragraphs');
    await button('Previous match').click();
    await current(1, '1 of 3 paragraphs');

    // Manual scrolling and clicking another occurrence must override the keyboard cursor.
    await block(11).getByRole('button', { name: 'Show in Context' }).click();
    await ready();
    assert.equal(await search.inputValue(), '');
    assert.equal(await mode('Bilingual').isChecked(), true);
    assert.equal(await block(11).evaluate(node => node.classList.contains('current')), true);
    assert.equal(await page.locator('.reader-list .block').count(), blocks.length);
    assert.deepEqual(await marked(), []);
    await back();
    await current(11, '2 of 3 paragraphs');
    assert.equal(await search.inputValue(), query);
    assert.equal(await mode('Translation').isChecked(), true);
    await forward();
    assert.equal(await mode('Bilingual').isChecked(), true);
    assert.equal(await search.inputValue(), '');
    await back();
    await button('Done').click();
    await ready();
    await page.waitForFunction(top => Math.abs(document.querySelector('.main-scroll').scrollTop - top) < 2, origin);

    await mode('Original').check();
    await search.fill('阈值');
    await current(11, '1 of 1 paragraph');
    assert.equal(await button('Next match').isDisabled(), true);
    assert.equal(await button('Previous match').isDisabled(), true);
    assert.equal(await block(5).count(), 0, 'a failed translation does not match');
    assert.deepEqual(await marked(), ['阈值']);
    assert.equal(await block(11).locator('.translation-text').isVisible(), true);
    await selectText(page, '#block-11 .translation-text', '阈值');
    await button('Show in Context').click();
    assert.equal(await mode('Bilingual').isChecked(), true);
    await back();
    await current(11, '1 of 1 paragraph');
    assert.equal(await mode('Original').isChecked(), true);
    assert.equal(await page.evaluate(() => getSelection().toString()), '阈值');
    assert.deepEqual(await marked(), ['阈值']);
    await search.fill('   ');
    await block(2).waitFor();
    assert.equal(await page.locator('.reader-search-results').count(), 0);
    for (const value of ['Control', 'café', '阈值', 'Control', 'no such text']) await search.fill(value);
    await page.getByText('No matching paragraphs', { exact: true }).waitFor();
    assert.equal(await page.locator('.reader-list .block').count(), 0);
    assert.deepEqual(await marked(), []);
    await search.press('Escape');
    await ready();
    assert.equal(await page.locator('.reader-list .block').count(), blocks.length);

    await page.setViewportSize({ width: 490, height: 310 });
    await page.keyboard.press('Control+f');
    await search.fill('café');
    await current(1, '1 of 3 paragraphs');
    assert.ok(await block(1).locator('.source-text').evaluate(node => {
      const bounds = node.getBoundingClientRect(), host = node.closest('.main-scroll').getBoundingClientRect();
      return bounds.top >= host.top - 1 && bounds.top < host.bottom - 12;
    }), 'starting another search reveals the first match, even in a short viewport');
    const fits = await page.locator('.reader-top').evaluate(el => {
      const bounds = el.getBoundingClientRect();
      const host = document.querySelector('.main-scroll').getBoundingClientRect();
      return el.scrollWidth <= el.clientWidth + 1 && host.height >= 50 && bounds.bottom <= host.top + 1 &&
        [...el.querySelectorAll('button, input')].every(node => {
          const b = node.getBoundingClientRect();
          return b.left >= bounds.left - 1 && b.right <= bounds.right + 1 && b.bottom <= bounds.bottom + 1;
        });
    });
    assert.ok(fits, 'search controls must fit at 200% on a 980×620 window');
    await page.screenshot({ path: path.join(workspace, 'compact.png') });
    console.log('Reader search passed: bilingual visibility, Unicode ranges, keyboard wrap, duplicate matches, context history, selection, Done, Escape, rapid replacement and compact layout.');
  } catch (error) {
    await page?.screenshot({ path: path.join(artifacts, 'reader-search-matches-failure.png') }).catch(() => {});
    throw error;
  } finally {
    await app?.close().catch(() => {});
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
