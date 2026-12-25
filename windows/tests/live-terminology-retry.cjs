// Opt-in real-model check. All data is synthetic, and only local Ollama is used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchTestReader } = require('./launch-test-reader.cjs');
const { observeLocalOllama } = require('./observe-local-ollama.cjs');
const { selectText } = require('./select-passage.cjs');
const { openPasteText, loadPastedText, openWorkspaceView } = require('./sidebar-controls.cjs');
const { defaults } = require('../electron/storage.cjs');

async function run() {
  const cwd = path.resolve(__dirname, '..');
  const artifacts = path.join(cwd, 'test-artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const workspace = fs.mkdtempSync(path.join(artifacts, 'live-terminology-'));
  const model = 'translategemma:4b';
  const source = 'On the test set, the ensemble system improved the F1 score by 1.5 points. The single model gained 1.3 points.';
  const term = 'ensemble system', preferred = '集成系统';
  const base = 'http://127.0.0.1:11434';
  const proxy = await observeLocalOllama(base);
  const launch = () => launchTestReader({ cwd, env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: workspace } });
  let app;
  try {
    fs.writeFileSync(path.join(workspace, 'settings.json'), JSON.stringify({
      ...defaults, onboardingCompletedVersion: 1, autoCheckUpdates: false, ollamaBaseURL: proxy.url,
      sourceLanguage: 'English', targetLanguage: 'Simplified Chinese', translationModel: model
    }));
    app = await launch();
    const version = await app.evaluate(({ app }) => app.getVersion());
    let page = await app.firstWindow();
    const button = name => page.getByRole('button', { name, exact: true });
    const row = () => page.locator('#block-1');
    const output = () => row().locator('.translation-text.done');
    await (await openPasteText(page)).fill(source);
    const id = await loadPastedText(page, { view: 'Reader' });
    await row().getByRole('button', { name: 'Translate Paragraph', exact: true }).click();
    await output().waitFor({ timeout: 120000 });
    const first = await output().innerText();
    assert.equal(proxy.calls.length, 1);
    assert.ok(!proxy.calls[0].prompt.includes(preferred));
    if (await button('Show Research Inspector').isVisible()) await button('Show Research Inspector').click();
    await selectText(page, '#block-1 .source-text', term);
    await page.getByPlaceholder('Approved translation').fill(preferred);
    await button('Save term').click();
    await page.getByText('Term saved for future translations.', { exact: true }).waitFor();
    const action = async name => {
      await row().getByRole('button', { name: 'Paragraph actions', exact: true }).click();
      await page.getByRole('menuitem', { name, exact: true }).click();
    };
    await action('Translate This Paragraph');
    await page.locator('.reader-list').getByText(/already has a saved translation/).waitFor();
    assert.equal(await output().innerText(), first);
    assert.equal(proxy.calls.length, 1, 'A saved translation should not regenerate on a terminology edit');
    await action('Generate New Translation');
    await page.locator('.reader-list').getByText(/Translation pass finished/).waitFor({ timeout: 120000 });
    const revised = await output().innerText();
    assert.equal(proxy.calls.length, 2);
    assert.ok(proxy.calls[1].prompt.includes(JSON.stringify({ source: term, translation: preferred })));
    for (const value of [preferred, '1.5', '1.3', 'F1']) assert.ok(revised.includes(value), revised);
    const { models } = await (await fetch(base + '/api/ps', { signal: AbortSignal.timeout(5000) })).json();
    const loaded = models.find(item => item.name === model || item.model === model);
    assert.ok(loaded);
    await app.close();
    app = await launch();
    page = await app.firstWindow();
    await openWorkspaceView(page, 'Reader');
    await output().getByText(revised, { exact: true }).waitFor();
    const paper = await page.evaluate(id => window.paperBridge.loadPaper(id), id);
    assert.equal(paper.blocks[0].text, source);
    assert.equal(paper.blocks[0].translation, revised);
    assert.equal(proxy.calls.length, 2, 'Reopening should reuse the replacement translation');
    const { glossary } = await page.evaluate(() => window.paperBridge.bootstrap());
    assert.ok(glossary.some(item => item.source === term && item.target === preferred));
    console.log(JSON.stringify({ version, model, first, revised, requests: proxy.calls.length, reopened: true,
      sizeBytes: loaded.size, vramBytes: loaded.size_vram }));
  } finally {
    try { await app?.close(); } finally { await proxy.close(); }
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
