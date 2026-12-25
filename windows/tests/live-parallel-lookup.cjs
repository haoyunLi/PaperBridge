const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { launchTestReader } = require('./launch-test-reader.cjs');
const { openPasteText, loadPastedText, openWorkspaceView } = require('./sidebar-controls.cjs');
const { observeLocalOllama } = require('./observe-local-ollama.cjs');
const { selectText } = require('./select-passage.cjs');
const { defaults } = require('../electron/storage.cjs');

const base = 'http://127.0.0.1:11434';
const model = 'translategemma:4b';
const source = [
  'The solar panel supplied power to the temperature sensor. Researchers measured the temperature every hour. A backup battery kept the instrument running after sunset.',
  'The efficiency increased from 12.5% to 14.8%. The study did not establish a causal relationship.',
  'At 300 K, the mean voltage was 1.25 V. The difference was not statistically significant (p = 0.08).',
  'The electrical current increased when the switch was closed. The voltage remained stable.',
  'The dry mass of the sample was twelve grams. Researchers used an analytical balance for this measurement.',
  'The confidence interval includes zero. The researchers did not find a significant difference between groups.'
];

async function waitForRequest(seen) {
  for (let i = 0; i < 300; i++) {
    if (seen()) return;
    await delay(50);
  }
  throw new Error('The local model did not receive the expected request.');
}

async function run() {
  const cwd = path.resolve(__dirname, '..');
  const workspace = fs.mkdtempSync(path.join(cwd, 'test-artifacts', 'parallel-lookup-'));
  const launch = () => launchTestReader({ cwd,
    env: { ...process.env, PAPERBRIDGE_WORKSPACE: workspace, NODE_ENV: 'production' } });
  const proxy = await observeLocalOllama(base);
  const lookups = () => proxy.calls.filter(call => call.prompt.includes(source[3].split('.')[0].replace('current', '_____')));
  let app;
  try {
    fs.writeFileSync(path.join(workspace, 'settings.json'), JSON.stringify({
      ...defaults, ollamaBaseURL: proxy.url, translationModel: model, quickLookupModel: model,
      autoCheckUpdates: false, onboardingCompletedVersion: 1
    }));
    app = await launch();
    const page = await app.firstWindow();
    const version = await app.evaluate(({ app }) => app.getVersion());
    await openPasteText(page);
    await page.locator('.paste-area').fill(source.join('\n\n'));
    await loadPastedText(page, { view: 'Reader' });
    const button = name => page.getByRole('button', { name, exact: true });
    if (await button('Show Research Inspector').isVisible()) await button('Show Research Inspector').click();
    await button('Translate Paper').click();
    await waitForRequest(() => proxy.calls.length > 0);
    await selectText(page, '#block-4 .source-text', 'current');
    const panel = page.locator('.inspector');
    const translate = panel.getByRole('button', { name: 'Translate', exact: true });
    await translate.click();
    await waitForRequest(() => lookups().length > 0);
    await panel.getByRole('button', { name: 'Cancel lookup', exact: true }).click();
    await panel.getByText('Quick lookup cancelled.', { exact: true }).waitFor();
    assert.ok(await button('Stop').isVisible(), 'The paper translation should still be running');
    await page.keyboard.press('Control+Shift+t');
    const output = panel.locator('.inspector-result.translate p');
    await output.waitFor({ timeout: 120000 });
    const translation = (await output.innerText()).trim();
    assert.match(translation, /电流/);
    const requests = lookups().length;
    assert.equal(requests, 2, 'One cancelled lookup and one retry should reach Ollama');
    const parallel = await button('Stop').isVisible();
    await translate.click();
    await panel.getByText('Using cached quick lookup.', { exact: true }).waitFor();

    const { models } = await fetch(base + '/api/ps').then(response => response.json());
    const vram = models.find(entry => entry.name === model)?.size_vram;
    const last = '#block-6 .translation-text.done';
    await page.locator(last).waitFor({ timeout: 180000 });
    assert.equal(lookups().length, requests, 'The cached lookup should not call Ollama');
    const paragraphs = await page.locator('.translation-text.done').allInnerTexts();
    assert.equal(paragraphs.length, source.length);
    assert.match(paragraphs[2], /1\.25/);
    assert.match(paragraphs[2], /0\.08/);
    await app.close();
    app = await launch();
    const reopened = await app.firstWindow();
    await openWorkspaceView(reopened, 'Reader');
    await reopened.locator(last).waitFor();
    assert.deepEqual(await reopened.locator('.translation-text.done').allInnerTexts(), paragraphs);
    const report = { version, model, vram, translation, requests, parallel, paragraphs, reopened: true };
    fs.writeFileSync(path.join(workspace, 'report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ workspace, ...report }));
  } finally {
    try { await app?.close(); } finally { await proxy.close(); }
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
