const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');
const { defaults } = require('../electron/storage.cjs');
const { observeLocalOllama } = require('./observe-local-ollama.cjs');
const { openPasteText, loadPastedText } = require('./sidebar-controls.cjs');

async function run() {
  const samples = [
    ['bank', 'The river bank eroded during the flood.', /^(?:河岸|岸边|岸)$/],
    ['bank', 'The bank approved the mortgage loan.', /^银行$/],
    ['cell', 'The lithium-ion cell discharged at 4 A.', /^(?:电池|电芯|电池单元)$/],
    ['cell', 'The epithelial cell divided after treatment.', /^细胞$/],
    ['current', 'The current through the resistor was measured at 3 A.', /^电流$/],
    ['current', 'The current model supersedes the version published in 2019.', /^(?:当前|现有|目前|现行|现在)(?:的)?$/]
  ];
  const root = path.resolve(__dirname, '..');
  const workspace = fs.mkdtempSync(path.join(root, 'test-artifacts', 'local-term-meanings-'));
  const model = 'translategemma:4b';
  const proxy = await observeLocalOllama('http://127.0.0.1:11434');
  fs.writeFileSync(path.join(workspace, 'settings.json'), JSON.stringify({
    ...defaults, ollamaBaseURL: proxy.url, quickLookupModel: model, autoCheckUpdates: false, onboardingCompletedVersion: 1
  }));
  const executablePath = process.env.PAPERBRIDGE_TEST_EXECUTABLE;
  let app;
  try {
    app = await electron.launch({ ...(executablePath && { executablePath }), cwd: root,
      args: [...(executablePath ? [] : ['.']), '--user-data-dir=' + path.join(workspace, 'profile')],
      env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: workspace } });
    const page = await app.firstWindow();
    await openPasteText(page);
    await page.locator('.paste-area').fill(samples.map(([, sentence]) => sentence).join(' '));
    await loadPastedText(page, { view: 'Reader' });
    const results = [];
    for (const [word, sentence, expected] of samples) {
      const callsBefore = proxy.calls.length;
      await page.locator('#block-1 .source-text').evaluate((surface, { word, sentence }) => {
        const node = surface.firstChild;
        const start = node.textContent.indexOf(sentence);
        if (start < 0) throw Error('Missing sentence in Reader');
        const offset = start + sentence.indexOf(word);
        const range = document.createRange();
        range.setStart(node, offset); range.setEnd(node, offset + word.length);
        const selected = getSelection();
        selected.removeAllRanges(); selected.addRange(range);
        surface.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      }, { word, sentence });
      const controls = page.locator('.inspector:visible, .selection-toolbar:visible').filter({ has: page.getByRole('button', { name: 'Translate', exact: true }) }).first();
      await controls.getByRole('button', { name: 'Translate', exact: true }).click();
      const output = controls.locator('.inspector-result.translate p');
      await output.waitFor({ timeout: 120000 });
      const translation = (await output.innerText()).trim();
      const requests = proxy.calls.slice(callsBefore);
      results.push({ word, sentence, translation, requests: requests.length, usedSentence: requests[0]?.prompt.includes(sentence.replace(word, '_____')),
        expectedMeaning: expected.test(translation) && translation.length <= 12 });
    }
    const loaded = await fetch('http://127.0.0.1:11434/api/ps').then(response => response.json());
    const report = { version: await app.evaluate(({ app }) => app.getVersion()), model, vram: loaded.models.find(entry => entry.name === model)?.size_vram, results };
    fs.writeFileSync(path.join(workspace, 'meanings.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ workspace, ...report }));
    assert.ok(results.every(result => result.usedSentence && result.expectedMeaning && result.requests === 1));
  } finally {
    if (app) await app.close();
    await proxy.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
