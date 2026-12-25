const { revealSidebarSource, openPasteText, loadPastedText, openWorkspaceView } = require('./sidebar-controls.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { launchTestReader } = require('./launch-test-reader.cjs');

async function waitFor(predicate, label, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function run() {
  const root = path.resolve(__dirname, '..');
  const artifacts = path.join(root, 'test-artifacts');
  const workspace = path.join(artifacts, 'menu-ui-workspace');
  if (!workspace.startsWith(artifacts + path.sep)) throw new Error('Unexpected menu UI test workspace');
  fs.mkdirSync(artifacts, { recursive: true });
  fs.rmSync(workspace, { recursive: true, force: true });
  fs.mkdirSync(workspace, { recursive: true });
  const generationRequests = [];
  const ollama = http.createServer((request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.url === '/api/tags') return response.end(JSON.stringify({ models: [{ model: 'translategemma:4b' }] }));
    if (request.url === '/api/ps') return response.end(JSON.stringify({ models: [] }));
    if (request.url === '/api/generate') {
      request.resume();
      request.on('end', () => generationRequests.push(response));
      return;
    }
    response.statusCode = 404; response.end('{}');
  });
  await new Promise(resolve => ollama.listen(0, '127.0.0.1', resolve));
  fs.writeFileSync(path.join(workspace, 'settings.json'), JSON.stringify({
    ollamaBaseURL: `http://127.0.0.1:${ollama.address().port}`, autoCheckUpdates: false, onboardingCompletedVersion: 1
  }));

  let app;
  try {
    app = await launchTestReader({ cwd: root, env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: workspace }, timeout: 30000 });
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1320, height: 820 });
    await page.locator('.welcome').waitFor({ timeout: 20000 });
    const native = () => app.evaluate(({ Menu }) => {
      const values = {};
      for (const group of Menu.getApplicationMenu().items) for (const item of group.submenu.items) {
        if (item.id?.startsWith('command:')) values[item.id.slice(8)] = item.enabled;
      }
      return values;
    });
    const expectMenus = async expected => {
      await waitFor(async () => {
        const actual = await native();
        return Object.entries(expected).every(([command, enabled]) => actual[command] === enabled);
      }, `native menu state ${JSON.stringify(expected)}`);
    };
    const clickMenu = command => app.evaluate(({ Menu, BrowserWindow }, command) => {
      const item = Menu.getApplicationMenu().getMenuItemById(`command:${command}`);
      if (!item?.enabled) throw new Error(`Native menu ${command} is disabled`);
      item.click(null, BrowserWindow.getAllWindows()[0]);
    }, command);

    await expectMenus({ openPdf: true, summary: false, export: false, generateSummary: false, primaryTask: false, translateSelection: false, focusReading: false, toggleSidebar: false });
    const more = () => page.getByRole('button', { name: 'More ···', exact: true }).click();
    const toolsDialog = page.getByRole('dialog', { name: 'More tools', exact: true });
    const reextract = toolsDialog.getByRole('button', { name: 'Re-extract PDF as New Copy' });
    await more();
    assert.equal(await reextract.isEnabled(), true);
    assert.equal(await toolsDialog.getByRole('button', { name: 'Generate Summary' }).isDisabled(), true);
    await toolsDialog.getByRole('button', { name: 'Paper Library' }).click();
    await page.getByRole('dialog', { name: 'Paper Library' }).getByRole('button', { name: 'Close dialog' }).click();
    await revealSidebarSource(page);
    await openPasteText(page);
    await page.locator('.paste-area').fill('Abstract\n\nThis paper studies deterministic menu state transitions.');
    await loadPastedText(page, { view: 'Paper' });
    await page.locator('.paper-preview-block').first().waitFor();
    await expectMenus({ summary: true, export: true, generateSummary: true, generateFullTranslation: true, primaryTask: true, undo: false, highlightSelection: false, focusReading: true, toggleSidebar: true });

    const button = name => page.getByRole('button', { name, exact: true });
    const settingsDialog = page.getByRole('dialog', { name: 'Settings', exact: true });
    const updatesTab = settingsDialog.getByRole('tab', { name: 'Updates', exact: true });
    const checkNow = settingsDialog.getByRole('button', { name: 'Check now', exact: true });
    // Manual checks must surface progress and a result even with automatic checks turned off.
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('updates:check');
      globalThis.menuUpdateChecks = [];
      ipcMain.handle('updates:check', (_event, automatic) => {
        globalThis.menuUpdateChecks.push(automatic);
        if (globalThis.menuUpdateChecks.length > 1) throw new Error('Windows release feed temporarily unavailable');
        return new Promise(resolve => { globalThis.finishMenuUpdate = resolve; });
      });
    });
    await clickMenu('checkUpdates');
    await settingsDialog.getByText('Checking Windows releases…', { exact: true }).waitFor();
    assert.equal(await updatesTab.getAttribute('aria-selected'), 'true');
    assert.equal(await checkNow.isDisabled(), true);
    await expectMenus({ checkUpdates: false, primaryTask: false });
    await waitFor(() => app.evaluate(() => typeof globalThis.finishMenuUpdate === 'function'), 'manual update check');
    assert.deepEqual(await app.evaluate(() => globalThis.menuUpdateChecks), [false]);
    await app.evaluate(() => globalThis.finishMenuUpdate({ status: 'current' }));
    await settingsDialog.getByText('You have the latest published Windows version.', { exact: true }).waitFor();
    assert.equal(await checkNow.isEnabled(), true);
    await button('Close dialog').click();
    await expectMenus({ checkUpdates: true, primaryTask: true });

    // Native events may have been queued before a dialog disabled the corresponding menu items.
    const sendQueued = commands => app.evaluate(({ BrowserWindow }, commands) => {
      const contents = BrowserWindow.getAllWindows()[0].webContents;
      for (const command of commands) contents.send('paperbridge:command', command);
    }, commands);
    for (const [command, name] of [['library', 'Paper Library'], ['glossary', 'Saved Terminology'], ['settings', 'Settings']]) {
      await clickMenu(command);
      const dialog = page.getByRole('dialog', { name, exact: true });
      await dialog.waitFor();
      await expectMenus({ primaryTask: false, summary: false, find: false, generateSummary: false, generateFullTranslation: false,
        export: false, inspector: false, checkUpdates: command === 'settings' });
      await page.keyboard.press('Control+Enter');
      await page.keyboard.press('Control+1');
      await page.keyboard.press('Control+f');
      await sendQueued(['primaryTask', 'summary', 'find']);
      if (command === 'settings') {
        assert.equal(await dialog.getByRole('tab', { name: 'Local AI', exact: true }).getAttribute('aria-selected'), 'true');
        await dialog.getByRole('tab', { name: 'Reading', exact: true }).click();
        await clickMenu('checkUpdates');
        await dialog.getByText(/Windows release feed temporarily unavailable/).waitFor();
        assert.equal(await updatesTab.getAttribute('aria-selected'), 'true');
        assert.equal(await checkNow.isEnabled(), true);
        assert.deepEqual(await app.evaluate(() => globalThis.menuUpdateChecks), [false, false]);
      }
      await dialog.getByRole('button', { name: 'Close dialog', exact: true }).click();
      await expectMenus({ primaryTask: true, summary: true, find: true, export: true });
      assert.equal(await page.locator('.paper-preview-block').first().isVisible(), true, name + ' preserves the Paper view');
      assert.equal(generationRequests.length, 0, name + ' must not start a task behind the dialog');
    }
    await more();
    await app.evaluate(({ dialog }) => {
      dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
    });
    await reextract.click();
    await page.locator('.paper-preview-block').first().waitFor();
    await more();
    await toolsDialog.getByRole('button', { name: 'Saved Terminology' }).click();
    await page.getByRole('dialog', { name: 'Saved Terminology' }).getByRole('button', { name: 'Close dialog' }).click();
    await expectMenus({ focusReading: true, toggleSidebar: true });
    const sidebar = page.locator('.sidebar');
    const inspector = page.locator('.inspector');
    const expectPanels = async (sidebarVisible, inspectorVisible) => {
      await sidebar.waitFor({ state: sidebarVisible ? 'visible' : 'hidden' });
      await inspector.waitFor({ state: inspectorVisible ? 'visible' : 'hidden' });
    };
    await clickMenu('focusReading');
    await expectPanels(false, false);
    await button('Overview').click();
    await button('Exit Focus Reading').waitFor();
    await button('Full Translation').click();
    await button('Exit Focus Reading').click();
    await expectPanels(true, true);
    await clickMenu('toggleSidebar');
    await expectPanels(false, true);
    await button('Focus Reading').click();
    await expectPanels(false, false);
    await page.keyboard.press('Control+Alt+f');
    await expectPanels(false, true);

    await button('Focus Reading').click();
    await page.keyboard.press('Control+Alt+s');
    await expectPanels(true, false);
    await button('Focus Reading').waitFor();
    await button('Focus Reading').click();
    await button('Show Research Inspector').click();
    await expectPanels(false, true);
    await button('Focus Reading').waitFor();
    await button('Show Document Sidebar').click();
    await clickMenu('settings');
    await expectMenus({ focusReading: false, toggleSidebar: false });
    await button('Close dialog').click();
    await expectMenus({ focusReading: true, toggleSidebar: true });

    await openWorkspaceView(page, 'Reader');
    await page.locator('#block-2 .source-text').waitFor();
    await page.evaluate(() => {
      const source = document.querySelector('#block-2 .source-text');
      const text = source.firstChild;
      const range = document.createRange(); range.setStart(text, 0); range.setEnd(text, 10);
      const selected = window.getSelection(); selected.removeAllRanges(); selected.addRange(range);
      source.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    await page.locator('.inspector blockquote').waitFor();
    await expectMenus({ translateSelection: true, explainSelection: true, highlightSelection: true, undo: false });
    await clickMenu('highlightSelection');
    await page.locator('#block-2 .source-text mark').waitFor();
    assert.equal(await page.locator('#block-2 .source-text mark').innerText(), 'This paper');
    await expectMenus({ undo: true, undoAnnotation: true });
    await clickMenu('library');
    await expectMenus({ undo: false, undoAnnotation: false, highlightSelection: false, editSelectionNote: false });
    await sendQueued(['undoAnnotation', 'undo']);
    await page.getByRole('dialog', { name: 'Paper Library' }).getByRole('button', { name: 'Close dialog' }).click();
    await expectMenus({ undo: true, undoAnnotation: true });
    assert.equal(await page.locator('#block-2 .source-text mark').innerText(), 'This paper');
    await clickMenu('undo');
    await page.locator('#block-2 .source-text mark').waitFor({ state: 'detached' });
    await expectMenus({ undo: false });

    await page.getByRole('button', { name: 'Translate Paper', exact: true }).click();
    await waitFor(() => generationRequests.length === 1, 'delayed translation request');
    await expectMenus({ openPdf: false, export: false, primaryTask: false, generateSummary: false, generateFullTranslation: false,
      translateSelection: true, explainSelection: true, summary: true, find: true, highlightSelection: true });
    generationRequests[0].end(JSON.stringify({ response: '摘要', done: true }));
    await waitFor(() => generationRequests.length === 2, 'body translation after heading');
    await expectMenus({ openPdf: false, export: false, primaryTask: false, generateSummary: false, generateFullTranslation: false });
    generationRequests[1].end(JSON.stringify({ response: '菜单状态回归测试译文。', done: true }));
    await page.locator('#block-2 .translation-text.done').waitFor();
    await expectMenus({ openPdf: true, export: true, primaryTask: false, generateSummary: true, generateFullTranslation: true });
    const analysisPath = path.join(workspace, 'analysis.md');
    await app.evaluate(({ dialog }, file) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
      dialog.showOpenDialog = async () => { throw new Error('Plain text should use a file chooser, not a directory chooser.'); };
    }, analysisPath);
    await clickMenu('export');
    await page.getByText(`Exported ${analysisPath}`, { exact: true }).waitFor();
    assert.match(fs.readFileSync(analysisPath, 'utf8'), /This paper studies deterministic menu state transitions\.[\s\S]*菜单状态回归测试译文。/);
    await page.keyboard.press('Escape');
    await expectMenus({ translateSelection: false, explainSelection: false, highlightSelection: false });

    const sidebarDivider = page.getByRole('separator', { name: 'Resize Document Sidebar' });
    const inspectorDivider = page.getByRole('separator', { name: 'Resize Research Inspector' });
    const dragDivider = async (divider, delta) => {
      const box = await divider.boundingBox();
      assert.ok(box);
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + delta, y, { steps: 5 });
      await page.mouse.up();
    };
    await page.setViewportSize({ width: 980, height: 620 });
    await sidebarDivider.waitFor();
    assert.equal((await sidebar.boundingBox()).width, 264);
    await sidebarDivider.press('Home');
    assert.equal((await sidebar.boundingBox()).width, 240);
    await dragDivider(sidebarDivider, 90);
    assert.equal((await sidebar.boundingBox()).width, 300);
    assert.equal(await inspectorDivider.isVisible(), false);
    await inspector.locator('.inspector-body').waitFor();
    assert.match(await inspector.getAttribute('class'), /inspector-drawer/);
    const compact = await page.locator('.main-scroll').evaluate(host => host.scrollWidth <= host.clientWidth);
    assert.ok(compact, 'Resizing the document sidebar must leave the compact reading area within the window');
    const statusRail = page.locator('.workspace-status-rail');
    const savedIndicator = statusRail.getByText('Saved on this PC', { exact: true });
    await savedIndicator.waitFor();
    const [railBox, savedBox] = await Promise.all([statusRail.boundingBox(), savedIndicator.boundingBox()]);
    assert.ok(railBox.height <= 35 && railBox.x + railBox.width - (savedBox.x + savedBox.width) <= 24,
      'The saved indicator should use a compact line aligned to the right');
    await sidebarDivider.blur();
    await page.screenshot({ path: path.join(artifacts, 'resizable-layout-980.png') });

    await page.setViewportSize({ width: 1500, height: 900 });
    await inspectorDivider.waitFor();
    assert.equal((await inspector.boundingBox()).width, 330);
    await dragDivider(inspectorDivider, -110);
    assert.equal((await inspector.boundingBox()).width, 420);
    await inspectorDivider.press('Home');
    assert.equal((await inspector.boundingBox()).width, 280);
    await inspectorDivider.press('ArrowLeft');
    assert.equal((await inspector.boundingBox()).width, 288);
    await inspectorDivider.blur();
    await page.screenshot({ path: path.join(artifacts, 'resizable-layout-1500.png') });
    await clickMenu('focusReading');
    await expectPanels(false, false);
    assert.equal(await sidebarDivider.isVisible(), false);
    assert.equal(await inspectorDivider.isVisible(), false);
    await button('Exit Focus Reading').click();
    await expectPanels(true, true);
    assert.equal((await sidebar.boundingBox()).width, 300);
    assert.equal((await inspector.boundingBox()).width, 288);
    await page.setViewportSize({ width: 1320, height: 820 });

    // Stub environment discovery for onboarding. Menu state comes from the live renderer.
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('setup:status');
      ipcMain.handle('setup:status', () => ({ busy: false, hardware: { adapters: [], systemMemoryBytes: 16 * 1024 ** 3 },
        ollama: { installed: true, running: true, models: ['translategemma:4b'] },
        mineru: { installed: false, compatible: false, executable: '' },
        plan: { ollama: false, models: [], mineru: true, gpu: { index: null, reason: 'Test fixture' } } }));
    });
    await expectMenus({ onboarding: true });
    await clickMenu('onboarding');
    await page.getByRole('heading', { name: 'Getting Started', exact: true }).waitFor();
    await page.getByRole('heading', { name: 'Build your local reading setup.', exact: true }).waitFor();
    await expectMenus({ summary: false, export: false, generateSummary: false });
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await page.locator('.onboarding-modal').waitFor({ state: 'detached' });
    await expectMenus({ summary: true, export: true, generateSummary: true });
    console.log('Live renderer changes drove native menus, including analysis export, resizable panels, focus, selection, delayed translation, and Getting Started.');
  } finally {
    await app?.close();
    ollama.closeAllConnections();
    await new Promise(resolve => ollama.close(resolve));
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
