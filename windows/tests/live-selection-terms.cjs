const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchTestReader } = require('./launch-test-reader.cjs');
const { defaults } = require('../electron/storage.cjs');
const { observeLocalOllama } = require('./observe-local-ollama.cjs');
const { openPasteText, loadPastedText } = require('./sidebar-controls.cjs');

async function run() {
  const reverse = process.argv.includes('--reverse');
  const samples = reverse ? require('./mac-parity/selection-terms-reverse.json') : require('./mac-parity/selection-terms.json');
  const root = path.resolve(__dirname, '..');
  const workspace = fs.mkdtempSync(path.join(root, 'test-artifacts', 'local-term-meanings-'));
  const model = 'translategemma:4b';
  const proxy = await observeLocalOllama('http://127.0.0.1:11434');
  fs.writeFileSync(path.join(workspace, 'settings.json'), JSON.stringify({
    ...defaults, ...(reverse && { sourceLanguage: 'Simplified Chinese', targetLanguage: 'English' }), ollamaBaseURL: proxy.url, quickLookupModel: model, autoCheckUpdates: false, onboardingCompletedVersion: 1
  }));
  const executablePath = process.env.PAPERBRIDGE_TEST_EXECUTABLE;
  let app;
  try {
    app = await launchTestReader({ executablePath, cwd: root,
      env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: workspace } });
    const page = await app.firstWindow();
    await openPasteText(page);
    await page.locator('.paste-area').fill(samples.map(sample => sample.sentence).join(' '));
    await loadPastedText(page, { view: 'Reader' });
    const results = [];
    for (const { word, sentence, translations, drag, allowStrictRetry } of samples) {
      const callsBefore = proxy.calls.length;
      const surface = page.locator('#block-1 .source-text');
      const points = await surface.evaluate((element, { word, sentence }) => {
        const node = element.firstChild;
        const sentenceOffset = node.textContent.indexOf(sentence);
        if (sentenceOffset < 0 || !sentence.includes(word)) throw Error('Missing term or sentence in Reader');
        const start = sentenceOffset + sentence.indexOf(word);
        const range = document.createRange();
        range.setStart(node, start); range.setEnd(node, start + word.length);
        const host = element.closest('.main-scroll');
        if (host) host.scrollTop += range.getBoundingClientRect().top - host.getBoundingClientRect().top - host.clientHeight / 2;
        const rects = Array.from(range.getClientRects());
        const first = rects[0], last = rects.at(-1);
        return { from: first.left + 0.2, to: last.right - 0.2, centerX: first.left + first.width / 2,
          firstY: first.top + first.height / 2, lastY: last.top + last.height / 2 };
      }, { word, sentence });
      if (drag || word.includes(' ')) {
        await page.mouse.move(points.from, points.firstY);
        await page.mouse.down();
        await page.mouse.move(points.to, points.lastY, { steps: 8 });
        await page.mouse.up();
      } else {
        await page.mouse.dblclick(points.centerX, points.firstY);
      }
      const rawSelection = await page.evaluate(() => String(getSelection()));
      assert.equal(rawSelection.trim(), word);
      const controls = page.locator('.inspector:visible, .selection-toolbar:visible').filter({ has: page.getByRole('button', { name: 'Translate', exact: true }) }).first();
      await controls.getByRole('button', { name: 'Translate', exact: true }).click();
      const output = controls.locator('.inspector-result.translate p');
      await output.waitFor({ timeout: 120000 });
      const translation = (await output.innerText()).trim();
      const requests = proxy.calls.slice(callsBefore);
      const reference = sentence.replace(word, '_____');
      const strictRetry = allowStrictRetry && requests.length === 2 && requests[1].prompt.startsWith('Translate only the exact text between')
        && !requests[1].prompt.includes(reference);
      results.push({ word, rawSelection, sentence, translation, requests: requests.length, responses: requests.map(request => request.response),
        usedSentence: requests[0]?.prompt.includes(reference), withinRequestLimit: requests.length === 1 || Boolean(strictRetry),
        expectedMeaning: translations.some(value => value.toLowerCase() === translation.toLowerCase()) });
    }
    const loaded = await fetch('http://127.0.0.1:11434/api/ps').then(response => response.json());
    const report = { version: await app.evaluate(({ app }) => app.getVersion()), model, vram: loaded.models.find(entry => entry.name === model)?.size_vram, results };
    fs.writeFileSync(path.join(workspace, 'meanings.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ workspace, ...report }));
    assert.ok(results.every(result => result.usedSentence && result.expectedMeaning && result.withinRequestLimit));
  } finally {
    if (app) await app.close();
    await proxy.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
