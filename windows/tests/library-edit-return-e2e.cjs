const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { _electron: electron } = require('playwright-core');
const { createStore, defaults } = require('../electron/storage.cjs');

async function run() {
  const root = path.resolve(__dirname, '..'), artifacts = path.join(root, 'test-artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const dir = fs.mkdtempSync(path.join(artifacts, 'library-edit-return-')), store = createStore(dir);
  store.saveSettings({ ...defaults, onboardingCompletedVersion: 1, autoCheckUpdates: false });
  for (let i = 1; i <= 45; i++) {
    const name = 'Observation ' + String(i).padStart(2, '0'), id = createHash('sha256').update(name).digest('hex');
    const blocks = i === 1 ? [] : [{ id: 1, text: 'The reading was 532 nm.', bookmark: true }];
    if (i === 2 || i === 3) Object.assign(blocks[0], { status: 'ok', translation: '读数为 532 nm。' });
    if (i === 3) blocks.push({ id: 2, text: 'Now continue reading.' });
    store.savePaper({ id, name, tags: [i > 4 ? 'spectroscopy' : 'draft'], type: i === 1 ? 'pdf' : 'text',
      sourceMode: i === 1 ? 'pdf' : 'text', extraction: 'Pasted text', createdAt: new Date(2026, 8, i).toISOString(), position: {}, blocks });
  }
  const exe = process.env.PAPERBRIDGE_TEST_EXECUTABLE;
  const app = await electron.launch({ cwd: root, ...(exe && { executablePath: exe }), args: [...(exe ? [] : ['.']), '--user-data-dir=' + path.join(dir, 'profile')],
    env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: dir } });
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(12000);
    await page.setViewportSize({ width: 1280, height: 710 });
    await page.locator('.title-wrap h1').getByText('Observation 45').waitFor();
    await page.keyboard.press('Control+f');
    const readerSearch = page.locator('.search');
    await readerSearch.fill('532 nm');
    const openLibrary = page.locator('button[title="Open library"]');
    await openLibrary.click();
    const library = page.getByRole('dialog', { name: 'Paper Library', exact: true });
    const editor = page.getByRole('dialog', { name: 'Edit Library Label', exact: true });
    const search = library.getByPlaceholder('Search titles and tags');
    const scope = library.getByRole('combobox', { name: 'Translation progress' });
    const focused = locator => locator.evaluate(node => document.activeElement === node);
    const rows = library.locator('.modal-list-row');
    assert.ok(await focused(search));
    await library.getByRole('status').getByText('45 of 45').waitFor();
    await rows.filter({ hasText: 'Observation 01' }).getByText('Original PDF').waitFor();
    await search.fill('  spectroSCopy    observation ');
    await search.press('Enter');
    assert.equal(await rows.count(), 41);
    await search.fill('45 spectroscopy');
    await rows.locator('.library-open').waitFor();
    await search.press('Enter');
    await library.waitFor({ state: 'hidden' });
    assert.equal(await readerSearch.inputValue(), '532 nm', 'reopening the active paper preserves the Reader search');
    await openLibrary.click();
    await scope.selectOption('complete');
    assert.equal(await rows.count(), 1);
    await rows.getByText('Observation 02').waitFor();
    await scope.selectOption('started');
    assert.equal(await rows.count(), 1);
    await rows.getByText('Observation 03').waitFor();
    await search.fill('unmatched');
    await library.getByRole('button', { name: 'Show All Papers' }).click();
    assert.equal(await scope.inputValue(), 'all');
    assert.equal(await search.inputValue(), '');
    assert.ok(await focused(search));
    await scope.selectOption('started');
    await search.fill('draft 03');
    await library.getByRole('button', { name: 'Edit label for Observation 03' }).click();
    await page.keyboard.press('Escape');
    assert.equal(await scope.inputValue(), 'started');
    assert.equal(await search.inputValue(), 'draft 03');
    await library.getByRole('button', { name: 'Clear', exact: true }).click();
    assert.equal(await scope.inputValue(), 'all');
    assert.ok(await focused(search));
    await search.fill('spectroscopy');
    const buttons = library.getByRole('button', { name: /^Edit label for / });
    const row = buttons.nth(29), original = (await row.getAttribute('aria-label')).slice('Edit label for '.length);
    const id = createHash('sha256').update(original).digest('hex');
    await row.scrollIntoViewIfNeeded(); await row.focus();
    const body = library.locator('.modal-body');
    const offset = await body.evaluate(node => node.scrollTop);
    assert.ok(offset > 300);
    const enter = async () => { await page.keyboard.press('Enter'); await editor.waitFor(); };
    const location = () => page.evaluate(() => ({ scroll: document.querySelector('.modal-body')?.scrollTop, focus: document.activeElement?.getAttribute('aria-label') }));
    const verifyReturn = async name => {
      await library.waitFor();
      assert.equal(await search.inputValue(), 'spectroscopy');
      const pos = await location();
      assert.equal(pos.focus, 'Edit label for ' + name);
      assert.ok(Math.abs(pos.scroll - offset) <= 3, JSON.stringify({ offset, pos }));
    };
    await enter(); await editor.getByLabel('Title', { exact: true }).fill('Uncommitted edit');
    await page.keyboard.press('Escape');
    if (process.argv.includes('--observe')) {
      console.log(JSON.stringify({ expectedRow: original, offset, libraryOpen: Boolean(await library.count()), current: await location() })); return;
    }
    await verifyReturn(original);
    assert.equal(store.list().find(entry => entry.id === id).name, original);
    for (const close of ['Cancel', 'Close dialog', 'backdrop']) {
      await enter();
      if (close === 'backdrop') await page.mouse.click(6, 6);
      else await editor.getByRole('button', { name: close, exact: true }).click();
      await verifyReturn(original);
    }
    await enter();
    const input = editor.getByLabel('Title', { exact: true });
    assert.ok(await input.evaluate(node => document.activeElement === node));
    await input.fill('');
    const session = await page.context().newCDPSession(page);
    await session.send('Input.imeSetComposition', { text: '低温观测', selectionStart: 4, selectionEnd: 4 });
    await input.press('Enter');
    await editor.waitFor();
    await session.send('Input.insertText', { text: '低温观测记录' });
    await session.detach();
    assert.equal(await input.inputValue(), '低温观测记录');
    const tags = editor.getByLabel('Tags, separated by commas');
    const validation = editor.getByRole('alert').getByText(/1–200 characters/);
    await input.fill('字'.repeat(201));
    await input.press('Enter');
    await validation.waitFor();
    assert.equal(store.list().find(item => item.id === id).name, original);
    await input.fill('低温观测记录');
    await tags.fill('光'.repeat(41));
    await tags.press('Enter');
    await validation.waitFor();
    await tags.fill(Array.from({ length: 21 }, (_, i) => i).join('，'));
    await tags.press('Enter');
    await validation.waitFor();
    await tags.fill('spectroscopy');
    await input.press('Enter');
    await library.waitFor();
    assert.equal(await search.inputValue(), '', 'successful saves reset filters');
    assert.ok(await focused(search));
    await search.fill('低温观测记录');
    await buttons.first().click();
    await tags.fill('reviewed，光学,reviewed');
    await editor.getByRole('button', { name: 'Save label', exact: true }).click();
    await library.waitFor();
    assert.equal(await search.inputValue(), '');
    assert.equal(await buttons.count(), 45);
    assert.ok(await focused(search));
    assert.deepEqual(store.list().find(item => item.id === id).tags, ['reviewed', '光学']);
    assert.ok(store.paper(id).blocks[0].bookmark);
    await search.fill('低温观测记录');
    await buttons.first().click();
    await editor.getByLabel('Title', { exact: true }).fill('Final checked label');
    await editor.getByRole('button', { name: 'Save label', exact: true }).click();
    await rows.getByText('Final checked label').waitFor();
    assert.ok(await focused(search));
    await search.fill('checked 光学 REVIEWED');
    assert.equal(await rows.count(), 1);
    await search.press('Enter');
    await page.getByRole('heading', { name: 'Final checked label' }).waitFor();
    console.log(JSON.stringify({ filtered: 41, offset, paths: ['Escape','Cancel','Close dialog','backdrop','Enter','Save label'],
      saved: store.list().find(item => item.id === id).name, filtersResetOnSave: true, uniqueMatchEnter: true }));
  } finally { await app.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
