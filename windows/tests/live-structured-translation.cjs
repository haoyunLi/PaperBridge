// Opt-in. Exercises structured translation against an installed Ollama model and records its actual inputs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { _electron: electron } = require('playwright-core');
const { defaults } = require('../electron/storage.cjs');
const { observeLocalOllama } = require('./observe-local-ollama.cjs');
const { openWorkspaceView } = require('./sidebar-controls.cjs');

async function run() {
  const root = path.resolve(__dirname, '..');
  const artifacts = path.join(root, 'test-artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const workspace = fs.mkdtempSync(path.join(artifacts, 'live-structured-'));
  const formula = '$F = m a$';
  const tex = process.argv.includes('--tex') ? ['\\(C_{50}\\)', '\\[R(t)=\\frac{A}{1+t}\\]'] : [];
  const code = '``printf(`sample`, "$&")``';
  const html = '<span title="signal > threshold">';
  const figure = '[![Calibration](images/panel(2).png)](supplement/figure(2).pdf)';
  const autolinks = process.argv.includes('--autolinks') ? [
    'https://example.org/controls/(baseline)/calibration#plot',
    'www.example.org/archive_(reference)/readings',
    'calibration+data@example.org'
  ] : [];
  const markdown = [
    'The control group measured acceleration with ' + formula + (tex.length ? ' and the dose response ' + tex[0] : '') + '. The instrument recorded each sample using ' + code + '.',
    'The report marked ' + html + 'the strongest response</span>. The calibration figure ' + figure + ' shows the response at low temperature.' + (tex.length ? ' The curve follows ' + tex[1] + '.' : ''),
    ...(autolinks.length ? ['The primary record is at ' + autolinks[0] + '. Independent readings are available at ' + autolinks[1] + '. Contact ' + autolinks[2] + ' for the raw measurements.'] : [])
  ].join('\n\n');
  const { parsedMarkdownBlocks } = await import('../src/academicMarkdown.mjs');
  const blocks = parsedMarkdownBlocks(markdown);
  const id = createHash('sha256').update(markdown).digest('hex');
  const model = process.env.PAPERBRIDGE_LIVE_MODEL || 'translategemma:4b';
  const base = process.env.PAPERBRIDGE_LIVE_OLLAMA || 'http://127.0.0.1:11434';
  const observation = await observeLocalOllama(base);
  const paper = { id, name: 'Control measurements', type: 'text', sourceMode: 'mineru', blocks,
    mineruBlocks: blocks, mineruMarkdown: markdown, position: { tab: 'Full Translation', displayMode: 'bilingual', block: 1 } };
  fs.mkdirSync(path.join(workspace, 'papers'));
  fs.writeFileSync(path.join(workspace, 'papers', id + '.json'), JSON.stringify(paper));
  fs.writeFileSync(path.join(workspace, 'last-paper.json'), JSON.stringify({ id }));
  fs.writeFileSync(path.join(workspace, 'settings.json'), JSON.stringify({ ...defaults, onboardingCompletedVersion: 1,
    sourceLanguage: 'English', targetLanguage: 'Simplified Chinese', aiProvider: 'ollama', ollamaBaseURL: observation.url,
    translationModel: model, autoCheckUpdates: false }));
  const exe = process.env.PAPERBRIDGE_TEST_EXECUTABLE;
  const launch = () => electron.launch({ cwd: root, ...(exe && { executablePath: exe }),
    args: [...(exe ? [] : ['.']), '--user-data-dir=' + path.join(workspace, 'profile')],
    env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: workspace } });
  const context = process.argv.includes('--context');
  const report = { workspace, model, source: markdown, context };
  let app = await launch();
  try {
    let page = await app.firstWindow();
    await openWorkspaceView(page, 'Full Translation');

    await page.getByRole('button', { name: context ? 'Translate full paper' : 'Build from Reader', exact: true }).click();
    const paperPath = path.join(workspace, 'papers', id + '.json');
    if (context) {
      await page.getByText(/^(?:Connected full translation finished\.|Kept the original text for \d+ failed passage)/).waitFor({ timeout: 180000 });
      const retry = page.getByRole('button', { name: 'Resume unfinished batches', exact: true });
      report.retried = await retry.isVisible();
      if (report.retried) await retry.click();
      await page.getByText(/^Connected full translation finished\./).waitFor({ timeout: 180000 });
      await page.waitForFunction(async id => (await window.paperBridge.loadPaper(id))?.connectedBlocks?.[0]?.status === 'ok', id);
    } else {
      await page.getByText(/^(?:Structure-preserving full translation saved\.|Full translation saved with \d+ unfinished block)/).waitFor({ timeout: 180000 });
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline && !JSON.parse(fs.readFileSync(paperPath, 'utf8')).blocks.every(block =>
        ['ok', 'failed'].includes(block.status))) await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!context && (tex.length || process.argv.includes('--retry-protected'))) {
      const firstPass = await page.evaluate(id => window.paperBridge.loadPaper(id), id);
      const failed = firstPass.blocks.filter(block => block.status === 'failed');
      report.retried = failed.map(block => block.id);
      if (failed.length) {
        await openWorkspaceView(page, 'Reader');
        for (const block of failed) {
          assert.match(block.error, /changed a protected formula/);
          await page.locator('#block-' + block.id + ' .failure').getByRole('button', { name: 'Retry', exact: true }).click();
          await page.locator('#block-' + block.id + ' .translation-text').waitFor({ timeout: 35000 });
          const until = Date.now() + 10000;
          while (Date.now() < until && JSON.parse(fs.readFileSync(paperPath, 'utf8')).blocks.find(item => item.id === block.id)?.status !== 'ok') {
            await new Promise(resolve => setTimeout(resolve, 50));
          }
        }
        await openWorkspaceView(page, 'Full Translation');
      }
    }
    const saved = await page.evaluate(id => window.paperBridge.loadPaper(id), id);
    report.version = await page.evaluate(async () => (await window.paperBridge.bootstrap()).version);
    const inputs = observation.calls.map(call => call.prompt);
    report.blocks = saved.blocks.map(({ status, translationMarkdown, error }) => ({ status, translationMarkdown, error }));
    const active = (await (await fetch(base + '/api/ps')).json()).models.find(item => item.name === model || item.model === model);
    report.modelVramBytes = active?.size_vram;
    assert.ok(report.modelVramBytes > 0, 'Expected model inference on the GPU');
    if (context) {
      assert.match(inputs[0], /The control group measured[\s\S]*__PAPERBRIDGE_BREAK_1__[\s\S]*The report marked/);
      assert.match(observation.calls[0].system, /consistent terminology and resolve references across paragraphs/);
      assert.equal(saved.connectedShared, false);
      assert.equal(saved.connectedBlocks.length, 1);
      assert.ok(report.blocks.every(block => block.status === 'pending' && !block.translationMarkdown));
      report.fullTranslation = saved.connectedTranslation;
      const paragraphs = report.fullTranslation.split('\n\n');
      assert.equal(paragraphs.length, blocks.length);
      assert.ok(paragraphs.every(text => /\p{Script=Han}/u.test(text)), JSON.stringify(paragraphs));
      assert.doesNotMatch(report.fullTranslation, /__PAPERBRIDGE_(?:TOKEN|BREAK)_/);
    } else {
      assert.ok(inputs.length >= 2, 'Expected requests for both paragraphs');
      assert.ok(report.blocks.every(block => block.status === 'ok' && /[\u3400-\u9fff]/u.test(block.translationMarkdown)), JSON.stringify(report.blocks));
    }
    for (const input of inputs) for (const literal of ['printf(', 'signal > threshold', 'panel(2).png', 'figure(2).pdf', 'F = m a', ...tex.map(item => item.slice(2, -2)), ...(autolinks.length ? ['calibration#plot', 'archive_(reference)', autolinks[2]] : [])]) {
      assert.ok(!input.includes(literal), 'Protected content reached the model: ' + literal);
    }
    for (const literal of [formula, code, html, '</span>', figure, ...autolinks, ...tex]) assert.ok(saved.connectedTranslation.includes(literal), literal);
    const destination = path.join(workspace, 'full-translation.md');
    await app.evaluate(({ dialog }, file) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: file }); }, destination);
    await page.getByRole('button', { name: 'More ···', exact: true }).click();
    await page.locator('.modal').getByRole('button', { name: 'Export Options…', exact: true }).click();
    await page.getByRole('button', { name: 'Full Translation Markdown', exact: true }).click();
    await page.getByText(/^Exported .*full-translation\.md$/).waitFor();
    assert.ok(fs.readFileSync(destination, 'utf8').includes(saved.connectedTranslation));
    await app.close();
    app = await launch();
    page = await app.firstWindow();
    await openWorkspaceView(page, context ? 'Full Translation' : 'Reader');
    const scope = context ? '[data-view-scope="fullTranslation"]' : '.translation-text';
    await page.locator(scope + ' code').waitFor();
    assert.equal(await page.locator(scope + ' code').textContent(), 'printf(`sample`, "$&")');
    assert.equal(await page.locator(scope + ' a').first().getAttribute('href'), 'supplement/figure(2).pdf');
    if (tex.length) {
      const annotations = await page.locator(scope + ' .katex annotation').evaluateAll(nodes =>
        nodes.map(node => ({ tex: node.textContent, display: Boolean(node.closest('.katex-display')) })));
      for (const [index, source] of tex.entries()) {
        assert.ok(annotations.some(item => item.tex === source.slice(2, -2) && item.display === (index === 1)));
      }
      report.readerEquations = annotations;
    }
    if (autolinks.length) {
      const links = await page.locator(scope + ' a').evaluateAll(elements => elements.map(element => element.getAttribute('href')).slice(1));
      report.readerLinks = links;
      assert.deepEqual(links, [autolinks[0], 'http://' + autolinks[1], 'mailto:' + autolinks[2]]);
    }
    assert.equal((await page.evaluate(id => window.paperBridge.loadPaper(id), id)).connectedTranslation, saved.connectedTranslation);
    report.passed = true;
  } finally {
    report.inputs = observation.calls.map(call => call.prompt);
    report.outputs = observation.calls.filter(call => call.response != null).map(call => call.response);
    await app.close();
    await observation.close();
    fs.writeFileSync(path.join(workspace, 'result.json'), JSON.stringify(report, null, 2));
    console.log(workspace);
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
