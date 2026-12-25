// Mirror Tests/ReadingReliabilityRegression.swift's fixed resume workload.
// Use an isolated loopback service so every model request can be counted.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { launchTestReader } = require('./launch-test-reader.cjs');
const { defaults } = require('../electron/storage.cjs');

async function run() {
  const cwd = path.resolve(__dirname, '..');
  const folder = path.join(cwd, 'test-artifacts');
  fs.mkdirSync(folder, { recursive: true });
  const workspace = fs.mkdtempSync(path.join(folder, 'resume-105-'));
  const calls = [];
  const model = 'test-resume:4b';
  const server = http.createServer(async (req, res) => {
    const reply = data => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
    if (req.url === '/api/tags') return reply({ models: [{ model, name: model }] });
    if (req.url === '/api/ps') return reply({ models: [] });
    if (req.url !== '/api/generate') { res.statusCode = 404; return reply({}); }
    let body = '';
    for await (const chunk of req) body += chunk;
    const id = Number(/Observation number (\d+) from the practice data\./.exec(JSON.parse(body).prompt)?.[1]);
    calls.push(id);
    reply({ response: '观察记录 ' + id, done: true });
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  let app;
  try {
    const settings = { ...defaults, ollamaBaseURL: 'http://127.0.0.1:' + server.address().port,
      translationModel: model, autoCheckUpdates: false, onboardingCompletedVersion: 1 };
    const id = crypto.createHash('sha256').update('resume-105').digest('hex');
    const rows = Array.from({ length: 105 }, (_, i) => ({
      id: i + 1, text: 'Observation number ' + (i + 1) + ' from the practice data.',
      status: i < 30 ? 'ok' : i === 30 ? 'failed' : 'pending',
      translation: i < 30 ? 'Saved translation ' + (i + 1) : ''
    }));
    const file = path.join(workspace, 'papers', id + '.json');
    const write = (dest, value) => fs.writeFileSync(dest, JSON.stringify(value));
    fs.mkdirSync(path.dirname(file));
    write(path.join(workspace, 'settings.json'), settings);
    write(path.join(workspace, 'last-paper.json'), { id });
    write(file, { id, name: 'Long paper', type: 'text', createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(), taskSettings: settings, blocks: rows, extraction: 'Pasted text',
      position: { block: 1, tab: 'Reader', displayMode: 'bilingual' } });
    const launch = async () => {
      app = await launchTestReader({ cwd, env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: workspace } });
      const page = await app.firstWindow();
      await page.locator('#block-1 .translation-text.done').waitFor({ timeout: 20000 });
      return page;
    };
    let page = await launch();
    const done = () => page.locator('.translation-text.done');
    assert.equal(await done().count(), 30);
    assert.deepEqual(calls, []);
    await page.getByRole('button', { name: 'Resume Translation', exact: true }).click();
    await page.locator('#block-105 .translation-text.done').waitFor({ timeout: 90000 });
    await page.locator('.task-progress').waitFor({ state: 'detached' });
    await page.locator('.save-status.saved').waitFor();
    const expected = rows.map(row => row.translation || '观察记录 ' + row.id);
    const ids = rows.slice(30).map(row => row.id);
    assert.deepEqual(calls, ids);
    assert.deepEqual(await done().allInnerTexts(), expected);
    await app.close(); app = null;
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual(saved.blocks.map(row => row.translation), expected);
    assert.ok(saved.blocks.every(row => row.status === 'ok'));
    page = await launch();
    assert.deepEqual(await done().allInnerTexts(), expected);
    await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
    await page.getByRole('tab', { name: 'Models', exact: true }).click();
    const provider = page.getByLabel('AI provider');
    await app.evaluate(({ ipcMain }) => {
      const save = ipcMain._invokeHandlers.get('paper:save');
      if (!save) throw new Error('Missing production paper:save handler');
      globalThis.__resumeArchiveBlocked = false;
      ipcMain.removeHandler('paper:save');
      ipcMain.handle('paper:save', (event, paper) => {
        if (paper.taskSettings?.aiProvider === 'openai') globalThis.__resumeArchiveBlocked = true;
        if (globalThis.__resumeArchiveBlocked) {
          throw new Error('Simulated full disk while archiving a model');
        }
        return save(event, paper);
      });
    });
    await provider.selectOption('openai');
    await page.locator('.save-status.error').filter({ hasText: 'Restored your earlier model' }).waitFor({ timeout: 5000 });
    assert.equal(await provider.inputValue(), 'ollama');
    assert.deepEqual(await done().allInnerTexts(), expected);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).taskSettings.aiProvider, 'ollama');
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click({ timeout: 5000 });
    await page.locator('.save-status.error').waitFor({ timeout: 5000 });
    await app.evaluate(() => { globalThis.__resumeArchiveBlocked = false; });
    // Restoring the Reader viewport can itself schedule a save on dialog close.
    // A successful autosave can remove Retry while it is gaining focus.
    await page.waitForFunction(() => {
      const badge = document.querySelector('.save-status');
      if (badge?.classList.contains('saved')) return true;
      const retry = badge?.querySelector('button');
      if (retry?.textContent !== 'Retry save' || retry.disabled) return false;
      retry.click();
      return true;
    }, undefined, { timeout: 5000 });
    await page.locator('.save-status.saved').waitFor({ timeout: 5000 });
    const recovered = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(recovered.taskSettings.aiProvider, 'ollama');
    assert.deepEqual(recovered.blocks.map(row => row.translation), expected);
    await app.close(); app = null;
    page = await launch();
    assert.deepEqual(await done().allInnerTexts(), expected);
    await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
    await page.getByRole('tab', { name: 'Models', exact: true }).click();
    const retryProvider = page.getByLabel('AI provider');
    assert.equal(await retryProvider.inputValue(), 'ollama');
    await retryProvider.selectOption('openai');
    await page.waitForFunction(() => !document.querySelector('.translation-text.done'));
    await retryProvider.selectOption('ollama');
    await page.waitForFunction(() => document.querySelectorAll('.translation-text.done').length === 105);
    assert.deepEqual(await done().allInnerTexts(), expected);
    await app.close(); app = null;
    page = await launch();
    assert.deepEqual(await done().allInnerTexts(), expected);
    assert.deepEqual(calls, ids, 'Reopening a complete paper and restoring the local provider must not cost another request');
    console.log(JSON.stringify({ initial: 30, total: 105, calls: calls.length, reopened: 3, failedSwitchRestored: true, providerRoundTrip: true }));
  } finally {
    try {
      await app?.evaluate(() => { globalThis.__resumeArchiveBlocked = false; }).catch(() => {});
      await app?.close();
    } finally { server.close(); }
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
