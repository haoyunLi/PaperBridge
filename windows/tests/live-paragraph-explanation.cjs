// Run against an installed local model and the packaged desktop reader.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchTestReader } = require('./launch-test-reader.cjs');
const { openPasteText, loadPastedText } = require('./sidebar-controls.cjs');
const { observeLocalOllama } = require('./observe-local-ollama.cjs');
const { defaults } = require('../electron/storage.cjs');

async function run() {
  const root = path.resolve(__dirname, '..');
  const artifacts = path.join(root, 'test-artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const workspace = fs.mkdtempSync(path.join(artifacts, 'physical-explanation-'));
  const proxy = await observeLocalOllama('http://127.0.0.1:11434');
  const model = process.env.PAPERBRIDGE_LIVE_EXPLAIN_MODEL || 'translategemma:4b';
  const source = 'At 300 K, the mean voltage was 1.25 V. The difference was not statistically significant (p = 0.08).';
  const twoTemperatures = 'The samples were held at 300 mK for 12 min, then measured at 25 °C. No change in resistance was detected.';
  fs.writeFileSync(path.join(workspace, 'settings.json'), JSON.stringify({ ...defaults, ollamaBaseURL: proxy.url,
    explainModel: model, onboardingCompletedVersion: 1, autoCheckUpdates: false }));
  let app;
  const launch = () => launchTestReader({ cwd: root, executablePath: process.env.PAPERBRIDGE_TEST_EXECUTABLE,
    env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: workspace } });
  try {
    app = await launch();
    const page = await app.firstWindow();
    await openPasteText(page);
    await page.locator('.paste-area').fill([source, twoTemperatures].join('\n\n'));
    await loadPastedText(page, { view: 'Reader' });
    await page.locator('#block-1').getByRole('button', { name: 'Explain full paragraph', exact: true }).click();
    const panel = page.locator('.paragraph-explanation');
    const language = panel.getByLabel('Explanation language');
    const actions = [
      ['first', 'English', 1], ['repeat', 'English', 0],
      ['change language', 'Simplified Chinese', 1], ['restore language', 'English', 0],
      ['generate new', 'English', 1], ['repeat new', 'English', 0]
    ];
    const results = [];
    const version = await app.evaluate(({ app }) => app.getVersion());
    for (const [action, requested, expected] of actions) {
      await language.selectOption(requested);
      const before = proxy.calls.length;
      const fresh = action === 'generate new';
      const button = panel.getByRole('button', { name: fresh ? 'Generate new explanation' : 'Explain full paragraph', exact: true });
      await button.click();
      await page.waitForFunction(() => !document.querySelector('.paragraph-explanation .inspector-link')?.disabled &&
        !!document.querySelector('.explanation-result > p')?.textContent.trim(), null, { timeout: 180000 });
      const explanation = await panel.locator('.explanation-result > p').innerText();
      assert.equal(await panel.locator('.explanation-result > strong').innerText(), requested);
      const requests = proxy.calls.length - before;
      if (requested === 'Simplified Chinese') {
        assert.match(explanation, /300\s*(?:K|开尔文)/i);
        assert.doesNotMatch(explanation, /300\s*(?:°\s*C|摄氏度)/i);
        assert.match(explanation, /1\.25\s*(?:V|伏)/i);
        assert.match(explanation, /0\.08/);
        assert.match(explanation, /不|未|无|没/);
      }
      results.push({ action, requested, requests, explanation });
      fs.writeFileSync(path.join(workspace, 'report.json'), JSON.stringify({ version, model, results }, null, 2));
      console.log(action + ' (' + requested + '): ' + requests + ' model requests');
      assert.equal(requests, expected, action);
      if (action === 'repeat' || action === 'restore language') assert.equal(explanation, results[0].explanation);
      if (action === 'repeat new') assert.equal(explanation, results.at(-2).explanation);
    }
    await page.locator('#block-2').getByRole('button', { name: 'Explain full paragraph', exact: true }).click();
    await language.selectOption('Simplified Chinese');
    await panel.getByRole('button', { name: 'Explain full paragraph', exact: true }).click();
    const second = await panel.locator('.explanation-result > p').innerText({ timeout: 180000 });
    assert.match(second, /12\s*(?:min|分钟)/i);
    assert.match(second, /不|未|无|没/);
    const comparison = panel.locator('.explanation-measurements');
    let review = '';
    if (await comparison.count()) {
      await comparison.locator('summary').click();
      review = await comparison.innerText();
    }
    for (const [reading, symbol] of [[/300\s*(?:mK|毫开)/i, '300 mK'], [/25\s*(?:°\s*C|摄氏度)/i, '25 °C']]) {
      if (!reading.test(second)) assert.ok(review.includes(symbol), 'The reader should call out the missing original measurement ' + symbol);
    }
    if (/0\s*(?:Ω|欧姆)/.test(second)) assert.match(review, /In the explanation:.*0\s*(?:Ω|欧姆)/);
    await app.close();
    app = await launch();
    const reopened = await app.firstWindow();
    await reopened.getByRole('button', { name: 'Reader', exact: true }).click();
    await reopened.locator('#block-2').getByRole('button', { name: 'Explain full paragraph', exact: true }).click();
    const restored = reopened.locator('.paragraph-explanation');
    await restored.getByLabel('Explanation language').selectOption('Simplified Chinese');
    const before = proxy.calls.length;
    await restored.getByRole('button', { name: 'Explain full paragraph', exact: true }).click();
    assert.equal(await restored.locator('.explanation-result > p').innerText(), second);
    assert.equal(proxy.calls.length, before);
    fs.writeFileSync(path.join(workspace, 'report.json'), JSON.stringify({ version, model, results, second, review, reopened: true }, null, 2));
    console.log('Restored the temperature explanation after restart without a model request.');
  } finally {
    try { await app?.close(); } finally { await proxy.close(); }
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
