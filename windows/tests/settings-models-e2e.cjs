const { revealSidebarSource, openPasteText, loadPastedText, openWorkspaceView } = require('./sidebar-controls.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

async function waitFor(predicate, label, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try { if (await predicate()) return; } catch { /* The settings write may still be in progress. */ }
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function run() {
  const root = path.resolve(__dirname, '..');
  const parent = path.join(root, 'test-artifacts');
  fs.mkdirSync(parent, { recursive: true });
  const artifacts = fs.mkdtempSync(path.join(parent, 'settings-models-'));
  const workspace = path.join(artifacts, 'workspace');
  fs.mkdirSync(workspace, { recursive: true });
  const settingsFile = path.join(workspace, 'settings.json');
  const saved = () => JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
  const assistants = settings => [settings.summaryModel, settings.explainModel, settings.quickLookupModel];
  const specialist = 'paperbridge-installed-specialist:1b';
  const endpointBModel = 'paperbridge-endpoint-b:1b';
  const installed = new Set(['translategemma:4b', 'gemma3:4b', specialist]);
  let loadedModels = [
    { name: 'gpu', size: 2 ** 30, size_vram: 2 ** 30 },
    { name: 'split', size: 2 ** 30, size_vram: 2 ** 29 },
    { name: 'cpu', size: 2 ** 30, size_vram: 0 },
    { name: 'unknown', size: 2 ** 30 }
  ];
  const pulls = [];
  let invalidInventory = false;
  let inventoryRequests = 0;
  const pendingInventoryB = [];
  let holdInventoryB = false;
  const errors = [];
  const viewports = [];
  const ollama = http.createServer((request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.url === '/api/tags') inventoryRequests++;
    if (request.url === '/api/tags' && invalidInventory) return response.end('<html>Local proxy is starting</html>');
    if (request.url === '/api/tags') return response.end(JSON.stringify({ models: [...installed].map(model => ({ model })) }));
    if (request.url === '/api/ps') {
      if (loadedModels === null) return; // Unresponsive endpoint, including retries.
      return response.end(JSON.stringify({ models: loadedModels }));
    }
    if (request.url !== '/api/pull') { response.statusCode = 404; return response.end('{}'); }
    let body = '';
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => {
      const payload = JSON.parse(body);
      const pull = { payload, response, closed: false };
      pulls.push(pull);
      response.on('close', () => { pull.closed = true; });
      response.setHeader('Content-Type', 'application/x-ndjson');
      response.write(`${JSON.stringify({ status: `Downloading fixture ${payload.model}`, completed: 25, total: 100 })}\n`);
    });
  });
  await new Promise(resolve => ollama.listen(0, '127.0.0.1', resolve));
  const ollamaB = http.createServer((request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.url === '/api/tags' && holdInventoryB) { pendingInventoryB.push(response); return; }
    if (request.url === '/api/tags') return response.end(JSON.stringify({ models: [{ model: endpointBModel }] }));
    if (request.url === '/api/ps') return response.end(JSON.stringify({ models: [] }));
    response.statusCode = 404; response.end('{}');
  });
  await new Promise(resolve => ollamaB.listen(0, '127.0.0.1', resolve));
  const endpointB = `http://127.0.0.1:${ollamaB.address().port}`;
  fs.writeFileSync(settingsFile, JSON.stringify({ onboardingCompletedVersion: 1, autoCheckUpdates: false,
    ollamaBaseURL: `http://127.0.0.1:${ollama.address().port}`, translationModel: 'translategemma:4b',
    summaryModel: specialist, explainModel: 'translategemma:4b', quickLookupModel: 'paperbridge-missing-model:1b' }));

  let app;
  let page;
  const card = model => page.locator(`.settings-models [data-model-id="${model}"]`);
  const clickTab = name => page.getByRole('tab', { name, exact: true }).click();
  async function openSettings() {
    await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
    await page.getByRole('tab', { name: 'Local AI', exact: true }).waitFor();
    await clickTab('Local AI');
  }
  async function launch() {
    const executablePath = process.env.PAPERBRIDGE_TEST_EXECUTABLE;
    app = await electron.launch({ cwd: root, ...(executablePath && { executablePath }),
      args: [...(executablePath ? [] : ['.']), '--user-data-dir=' + path.join(workspace, 'profile')],
      env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: workspace }, timeout: 30000 });
    page = await app.firstWindow();
    page.on('pageerror', error => errors.push(error.message));
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1));
    await page.setViewportSize({ width: 1320, height: 820 });
    await page.locator('.welcome').waitFor({ timeout: 20000 });
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('hardware:status');
      ipcMain.handle('hardware:status', () => ({ systemMemoryBytes: 64 * 1024 ** 3, modelStorage: { drive: 'T:', freeBytes: 155648 },
        adapters: [{ vendor: 'AMD', name: 'Integrated graphics', dedicatedMemoryBytes: 512 * 1024 ** 2 },
          { vendor: 'AMD', name: 'Mock AMD GPU', dedicatedMemoryBytes: 16 * 1024 ** 3 },
          { vendor: 'NVIDIA', name: 'Disconnected workstation GPU', problemCode: 22, dedicatedMemoryBytes: 48 * 1024 ** 3 }], cudaVersion: null }));
      ipcMain.removeHandler('mineru:status');
      ipcMain.handle('mineru:status', () => ({ compatible: false, installed: false, reason: 'No parser installed in this test fixture.' }));
    });
    await page.reload();
    await page.locator('.welcome').waitFor();
    await openSettings();
  }
  function finishPull(index) {
    installed.add(pulls[index].payload.model);
    pulls[index].response.end(`${JSON.stringify({ status: 'success', completed: 100, total: 100 })}\n`);
  }
  async function pastePaper(text, blockCount) {
    await revealSidebarSource(page);
    await openPasteText(page);
    await page.locator('.paste-area').fill(text);
    await loadPastedText(page, { view: 'Paper' });
    await page.waitForFunction(count => document.querySelectorAll('.paper-preview-block').length === count, blockCount);
  }
  async function checkSettingsNavigation(screenshot) {
    const sections = [
      ['Local AI', 'Set up local AI'], ['Parsing', 'PDF parsing'], ['Models', 'Ollama'],
      ['Reading', 'Translation direction'], ['Updates', /^Windows updates/], ['Local Data', 'Local workspace']
    ];
    for (const [name, heading] of sections) {
      const tab = page.getByRole('tab', { name, exact: true });
      await tab.click();
      assert.equal(await tab.getAttribute('aria-selected'), 'true');
      const panel = page.getByRole('tabpanel', { name, exact: true });
      await panel.getByRole('heading', { name: heading, exact: typeof heading === 'string' }).waitFor();
      const geometry = await tab.evaluate(button => {
        const panel = document.getElementById(button.getAttribute('aria-controls'));
        const box = button.getBoundingClientRect(), content = panel.getBoundingClientRect();
        const within = rect => rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1;
        return { tabVisible: within(box), panelVisible: within(content), hit: button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)) };
      });
      assert.deepEqual(geometry, { tabVisible: true, panelVisible: true, hit: true }, `${name}: tab and panel must remain usable inside the viewport`);
    }
    await page.getByRole('tab', { name: 'Local AI', exact: true }).focus();
    for (const [key, expected] of [['End', 'Local Data'], ['ArrowRight', 'Local AI'], ['ArrowLeft', 'Local Data'], ['Home', 'Local AI'], ['ArrowRight', 'Parsing']]) {
      await page.keyboard.press(key);
      const tab = page.getByRole('tab', { name: expected, exact: true });
      assert.equal(await tab.getAttribute('aria-selected'), 'true', `${key} selects ${expected}`);
      assert.equal(await tab.evaluate(button => document.activeElement === button), true, `${key} keeps focus on the selected tab`);
    }
    await clickTab('Local AI');
    viewports.push(await page.evaluate(() => ({ innerWidth, innerHeight, devicePixelRatio })));
    await page.screenshot({ path: path.join(artifacts, screenshot) });
  }

  try {
    await launch();
    assert.deepEqual(await page.getByRole('tab').allTextContents(), ['Local AI', 'Parsing', 'Models', 'Reading', 'Updates', 'Local Data']);
    assert.equal(await page.locator('.settings-models .model-card').count(), 9);
    assert.equal(await page.locator('[data-model-role="translation"] .model-card').count(), 3);
    assert.equal(await page.locator('[data-model-role="assistant"] .model-card').count(), 6);
    assert.equal(await page.locator('.model-space-warning').count(), 0, 'A custom endpoint may use another model drive');
    await page.getByText('This PC: 64 GiB system RAM', { exact: true }).waitFor();
    await page.getByText('Starting suggestion: TranslateGemma 12B', { exact: true }).waitFor();
    await page.locator('.settings-model-memory').getByText(/Mock AMD GPU \(AMD, 16 GiB dedicated\)/).waitFor();
    assert.doesNotMatch(await page.locator('.settings-model-memory').innerText(), /Disconnected workstation GPU/);
    assert.equal(await card('translategemma:4b').getByRole('button').count(), 0);
    await card('translategemma:4b').getByText('Selected', { exact: true }).waitFor();
    const links = await page.locator('.settings-models .model-card a').evaluateAll(items => items.map(item => item.href));
    assert.equal(links.length, 9);
    assert.equal(links.every(link => new URL(link).origin === 'https://ollama.com' && new URL(link).pathname.startsWith('/library/')), true);
    assert.equal(pulls.length, 0, 'Showing the recommendations must not start downloads');
    await page.screenshot({ path: path.join(artifacts, 'settings-models-recommendations.png') });

    await card('translategemma:12b').getByRole('button', { name: 'Download & use', exact: true }).click();
    await waitFor(() => pulls.length === 1, 'first recommended translation download');
    assert.deepEqual(pulls[0].payload, { model: 'translategemma:12b', stream: true });
    assert.equal(await card('translategemma:12b').getByRole('button', { name: 'Downloading…', exact: true }).isDisabled(), true);
    assert.equal(await page.locator('.settings-models .model-card button').evaluateAll(buttons => buttons.every(button => button.disabled)), true);
    await clickTab('Models');
    const memory = page.getByLabel('Ollama model memory');
    for (const label of ['gpu · GPU · 1 GiB in GPU memory', 'split · CPU + GPU · 512 MiB in GPU memory of 1 GiB total', 'cpu · CPU memory only', 'unknown · GPU memory unreported']) {
      await memory.getByText(label, { exact: true }).waitFor();
    }
    loadedModels = null;
    await memory.filter({ hasText: 'Could not read model memory' }).waitFor({ timeout: 20000 });
    loadedModels = [];
    await memory.filter({ hasText: 'No Ollama models are loaded' }).waitFor({ timeout: 12000 });
    loadedModels = [{ name: 'newly-loaded', size: 2 ** 30, size_vram: 2 ** 30 }];
    await memory.getByText('newly-loaded · GPU · 1 GiB in GPU memory', { exact: true }).waitFor({ timeout: 12000 });
    await page.getByText('Downloading fixture translategemma:12b', { exact: false }).waitFor();
    await page.getByRole('button', { name: 'Cancel download', exact: true }).click();
    await waitFor(() => pulls[0].closed, 'cancelled recommendation download stream');
    await page.getByRole('button', { name: 'Cancel download', exact: true }).waitFor({ state: 'detached' });
    assert.equal(saved().translationModel, 'translategemma:4b');
    assert.deepEqual(assistants(saved()), [specialist, 'translategemma:4b', 'paperbridge-missing-model:1b']);
    pulls[0].response.end(`${JSON.stringify({ status: 'success' })}\n`);
    await clickTab('Local AI');
    await card('translategemma:12b').getByRole('button', { name: 'Download & use', exact: true }).click();
    await waitFor(() => pulls.length === 2, 'retry recommendation download');
    invalidInventory = true;
    finishPull(1);
    await page.locator('.settings-download-status[role="alert"]').filter({ hasText: 'Refresh Models, then choose Use model' }).waitFor({ timeout: 15000 });
    assert.equal(saved().translationModel, 'translategemma:4b');
    assert.deepEqual(assistants(saved()), [specialist, 'translategemma:4b', 'paperbridge-missing-model:1b']);
    invalidInventory = false;
    await clickTab('Models');
    const connection = () => page.getByRole('status', { name: 'Ollama connection', exact: true });
    await connection().filter({ hasText: 'Ollama unavailable' }).waitFor();
    await page.getByRole('button', { name: 'Refresh models', exact: true }).click();
    await connection().filter({ hasText: 'Ollama ready' }).waitFor();
    await clickTab('Local AI');
    await card('translategemma:12b').getByRole('button', { name: 'Use model', exact: true }).click();
    await waitFor(() => saved().translationModel === 'translategemma:12b' && assistants(saved()).join('|') === [specialist, 'translategemma:12b', 'translategemma:12b'].join('|'), 'translation download applies only following/missing assistant roles');
    await card('translategemma:12b').getByText('Selected', { exact: true }).waitFor();
    await card('translategemma:4b').getByRole('button', { name: 'Use model', exact: true }).click();
    await waitFor(() => saved().translationModel === 'translategemma:4b' && assistants(saved()).join('|') === [specialist, 'translategemma:4b', 'translategemma:4b'].join('|'), 'installed translation selection retains the specialist');
    assert.equal(pulls.length, 2, 'Using an installed recommendation does not download again');

    await card('qwen3:4b-instruct').getByRole('button', { name: 'Download & use', exact: true }).click();
    await waitFor(() => pulls.length === 3, 'assistant recommendation download');
    finishPull(2);
    await waitFor(() => assistants(saved()).every(model => model === 'qwen3:4b-instruct'), 'downloaded assistant applies all three roles');
    assert.equal(saved().translationModel, 'translategemma:4b');
    await card('gemma3:4b').getByRole('button', { name: 'Use model', exact: true }).click();
    await waitFor(() => assistants(saved()).every(model => model === 'gemma3:4b'), 'installed assistant applies all three roles');
    assert.equal(pulls.length, 3);
    assert.equal(saved().translationModel, 'translategemma:4b');
    await clickTab('Models');
    assert.equal(await page.getByLabel('Translation model').inputValue(), 'translategemma:4b');
    for (const label of ['Summary model', 'Explanation model', 'Quick lookup model']) assert.equal(await page.getByLabel(label).inputValue(), 'gemma3:4b');
    await page.getByLabel('Quick lookup model').selectOption('qwen3:4b-instruct');
    await waitFor(() => saved().quickLookupModel === 'qwen3:4b-instruct', 'separate quick lookup role');
    await clickTab('Local AI');
    assert.equal(await card('gemma3:4b').getByRole('button', { name: 'Use model', exact: true }).isEnabled(), true, 'An assistant is selected only when all three roles use it');
    await card('gemma3:4b').getByRole('button', { name: 'Use model', exact: true }).click();
    await waitFor(() => assistants(saved()).every(model => model === 'gemma3:4b'), 'assistant role restoration');
    await page.setViewportSize({ width: 980, height: 620 });
    await page.waitForFunction(() => innerWidth >= 979 && innerWidth <= 981);
    await checkSettingsNavigation('settings-models-small.png');
    // This is Electron page zoom inside an actual 980x620 content window, not physical display DPI.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.clearDeviceMetricsOverride');
    await app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0];
      window.setContentSize(980, 620);
      window.webContents.setZoomFactor(1.5);
    });
    await page.waitForFunction(() => innerWidth < 800);
    await checkSettingsNavigation('settings-models-980x620-zoom150.png');
    const zoom = await app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0];
      return { contentSize: window.getContentSize(), zoomFactor: window.webContents.getZoomFactor() };
    });
    assert.equal(zoom.zoomFactor, 1.5);
    // Windows can round a native client area by one pixel when converting display scale.
    assert.ok(Math.abs(zoom.contentSize[0] - 980) <= 1 && Math.abs(zoom.contentSize[1] - 620) <= 1);
    await cdp.detach();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1));
    await app.close(); app = null;
    await launch();
    await card('gemma3:4b').getByText('Selected', { exact: true }).waitFor();
    await card('translategemma:4b').getByText('Selected', { exact: true }).waitFor();
    assert.equal(pulls.length, 3, 'Restarting Settings must not redownload selected models');

    // A background download belongs to its original paper and Ollama endpoint.
    // Restoring another paper while it finishes must not change the new paper's roles or model list.
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await pastePaper('Abstract\n\nSettings model task A.', 2);
    await pastePaper('Abstract\n\nSettings model task B.\n\nConclusion', 3);
    await openSettings();
    await clickTab('Models');
    const url = page.getByLabel('Ollama URL');
    const refresh = page.getByRole('button', { name: 'Refresh models', exact: true });
    const provider = page.getByLabel('AI provider');
    const endpointA = await url.inputValue();
    const beforeEditing = inventoryRequests;
    holdInventoryB = true;
    await url.fill(endpointB);
    await url.fill(endpointA);
    await url.fill(endpointB);
    await waitFor(() => pendingInventoryB.length === 1, 'automatic model check for the final URL');
    assert.equal(inventoryRequests, beforeEditing, 'An intermediate URL must not be checked');
    assert.equal(await refresh.isDisabled(), true);
    assert.equal(await connection().innerText(), 'Checking Ollama…');
    await provider.selectOption('openai');
    pendingInventoryB[0].end(JSON.stringify({ models: [{ model: 'stale-provider:1b' }] }));
    await provider.selectOption('ollama');
    await waitFor(() => pendingInventoryB.length === 2, 'resume checking the local endpoint after switching back');
    await url.fill(endpointA);
    await refresh.click();
    await connection().filter({ hasText: 'Ollama ready' }).waitFor();
    pendingInventoryB[1].end(JSON.stringify({ models: [{ model: 'stale-endpoint:1b' }] }));
    // Wait past the automatic refresh window to verify the manual request replaced it.
    await new Promise(resolve => setTimeout(resolve, 650));
    assert.equal(inventoryRequests, beforeEditing + 1);
    const modelNames = await page.getByLabel('Translation model').locator('option').allTextContents();
    assert.ok(modelNames.includes(specialist));
    assert.ok(!modelNames.some(name => name.startsWith('stale-')));
    holdInventoryB = false;
    await url.fill(endpointB);
    await connection().filter({ hasText: 'Ollama ready' }).waitFor();
    for (const label of ['Translation model', 'Summary model', 'Explanation model', 'Quick lookup model']) await page.getByLabel(label).selectOption(endpointBModel);
    await waitFor(() => saved().ollamaBaseURL === endpointB && saved().translationModel === endpointBModel && assistants(saved()).every(model => model === endpointBModel), 'paper B endpoint and roles');
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await page.locator('.library-row').filter({ hasText: '2 blocks' }).click();
    await page.getByText('Settings model task A.', { exact: false }).first().waitFor();
    await openSettings();
    await card('qwen3:8b').getByRole('button', { name: 'Download & use', exact: true }).click();
    await waitFor(() => pulls.length === 4, 'paper A background recommendation pull');
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await page.locator('.library-row').filter({ hasText: '3 blocks' }).click();
    await page.getByText('Settings model task B.', { exact: false }).first().waitFor();
    await openSettings();
    await clickTab('Models');
    assert.equal(await page.getByLabel('Ollama URL').inputValue(), endpointB);
    finishPull(3);
    await page.getByRole('button', { name: 'Cancel download', exact: true }).waitFor({ state: 'detached' });
    assert.equal(saved().ollamaBaseURL, endpointB);
    for (const label of ['Translation model', 'Summary model', 'Explanation model', 'Quick lookup model']) {
      assert.equal(await page.getByLabel(label).inputValue(), endpointBModel, 'Late completion must retain paper B model roles');
      assert.deepEqual(await page.getByLabel(label).locator('option').allTextContents(), [endpointBModel], 'Endpoint A models must not enter the endpoint B list');
    }
    const storedPapers = fs.readdirSync(path.join(workspace, 'papers')).filter(file => file.endsWith('.json')).map(file => JSON.parse(fs.readFileSync(path.join(workspace, 'papers', file), 'utf8')));
    const paperA = storedPapers.find(paper => paper.blocks.some(block => block.text === 'Settings model task A.'));
    const paperB = storedPapers.find(paper => paper.blocks.some(block => block.text === 'Settings model task B.'));
    assert.deepEqual(assistants(paperA.taskSettings), Array(3).fill('gemma3:4b'));
    assert.deepEqual(assistants(paperB.taskSettings), Array(3).fill(endpointBModel));
    // Direct Windows Ollama has a known model volume. Exercise the default address
    // with deterministic inventory so the test never requests or downloads local models.
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('ollama:models');
      ipcMain.handle('ollama:models', () => ['translategemma:4b']);
    });
    await url.fill('http://invalid:fixture-value@localhost:11434/?token=fixture-query');
    await page.getByText(/Invalid addresses are not saved/).waitFor();
    assert.equal(await url.getAttribute('aria-invalid'), 'true');
    await waitFor(() => saved().ollamaBaseURL === '', 'blocked endpoint remains disabled on disk');
    for (const file of ['settings.json', 'settings.json.backup', 'last-workspace.json']) {
      assert.doesNotMatch(fs.readFileSync(path.join(workspace, file), 'utf8'), /fixture-value|fixture-query/);
    }
    await page.getByRole('button', { name: 'Use default Ollama address', exact: true }).click();
    assert.equal(await url.inputValue(), 'http://localhost:11434');
    assert.equal(await url.getAttribute('aria-invalid'), 'false');
    await page.getByRole('button', { name: 'Refresh models', exact: true }).click();
    await page.getByLabel('Translation model').locator('option').filter({ hasText: 'translategemma:4b' }).waitFor({ state: 'attached' });
    await clickTab('Local AI');
    await page.getByText('Windows model drive T: · 155,648 bytes free at last check', { exact: true }).waitFor();
    await page.getByText('Starting suggestion: TranslateGemma 4B', { exact: true }).waitFor();
    assert.equal(await card('translategemma:4b').locator('.model-space-warning').count(), 0);
    for (const model of ['translategemma:12b', 'translategemma:27b']) {
      await card(model).locator('.model-space-warning').waitFor();
      assert.equal(await card(model).getByRole('button', { name: 'Download & use' }).isEnabled(), true);
    }
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('hardware:status');
      ipcMain.handle('hardware:status', () => ({ adapters: [{ name: 'NVIDIA GPU', vendor: 'NVIDIA' }],
        cudaDriver: [{ name: 'NVIDIA GPU' }], cudaVersion: '13.4' }));
    });
    await clickTab('Models');
    await page.getByRole('button', { name: 'Check', exact: true }).click();
    await page.getByText('The NVIDIA driver supports CUDA up to 13.4.', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(artifacts, 'settings-models-actions.json'), JSON.stringify({ pulls: pulls.map(pull => pull.payload), viewports, zoom, settings: saved() }, null, 2));
    console.log('Settings recommendations passed: nine cards, RAM and dedicated GPU memory suggestion, official links, cancellation across tabs, retry, download/use task roles, specialist retention, independent quick lookup, restart persistence, late completion isolation across papers/endpoints, and tab navigation at 980x620 with 100%/150% Electron zoom.');
  } finally {
    if (page && !page.isClosed()) await page.screenshot({ path: path.join(artifacts, 'settings-models-final.png') }).catch(() => {});
    await app?.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.webContents.setZoomFactor(1)).catch(() => {});
    await app?.close();
    ollama.closeAllConnections();
    ollamaB.closeAllConnections();
    await new Promise(resolve => ollama.close(resolve));
    await new Promise(resolve => ollamaB.close(resolve));
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
