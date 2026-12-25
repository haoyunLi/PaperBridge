// Opt-in device test: image-only PDF -> local MinerU OCR -> Reader text.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launchTestReader } = require('./launch-test-reader.cjs');
const { mineruPython } = require('../electron/mineru-discovery.cjs');

async function run() {
  const root = path.resolve(__dirname, '..');
  const artifacts = process.env.PAPERBRIDGE_LIVE_ARTIFACTS || path.join(root, 'test-artifacts');
  const installMineru = process.env.PAPERBRIDGE_LIVE_INSTALL_MINERU === '1';
  const expectDirectML = process.env.PAPERBRIDGE_LIVE_DIRECTML === '1';
  const toolsRoot = process.env.PAPERBRIDGE_TOOLS_ROOT;
  const onboarding = process.argv.includes('--onboarding-install');
  if (onboarding) assert.ok(installMineru, 'The first-run parser check needs a fresh managed installation');
  if (installMineru) {
    assert.ok(toolsRoot && path.isAbsolute(toolsRoot) && !fs.existsSync(toolsRoot), 'One-click testing requires a new absolute PAPERBRIDGE_TOOLS_ROOT');
    assert.ok(!process.env.PAPERBRIDGE_LIVE_MINERU, 'One-click testing must discover its managed installation');
  }
  const model = process.env.PAPERBRIDGE_LIVE_MODEL || 'translategemma:4b';
  const ollamaBaseURL = process.env.PAPERBRIDGE_LIVE_OLLAMA || 'http://127.0.0.1:11434';
  fs.mkdirSync(artifacts, { recursive: true });
  const workspace = fs.mkdtempSync(path.join(artifacts, 'live-ocr-workspace-'));
  const fax = process.argv.includes('--fax');
  const contextual = process.argv.includes('--context');
  const source = path.join(workspace, fax ? 'fax-calibration.pdf' : 'scanned-ocr-input.pdf');
  const passage = fax ? 'The carbon film produced a peak' : 'Researchers measured how a ceramic sample reacted';
  fs.writeFileSync(path.join(workspace, 'settings.json'), JSON.stringify({
    mineruExecutable: process.env.PAPERBRIDGE_LIVE_MINERU || '', mineruBackend: expectDirectML || onboarding ? 'auto' : 'pipeline',
    pdfExtractionMode: 'mineruPreferred', autoCheckUpdates: false, onboardingCompletedVersion: onboarding ? 0 : 1,
    translationModel: model, ollamaBaseURL, setupComponents: { ollama: false, models: false, mineru: true }
  }));
  const app = await launchTestReader({ cwd: root, env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: workspace }, timeout: 30000 });
  const installReport = { version: await app.evaluate(({ app }) => app.getVersion()), phases: [] };
  const saveInstallReport = () => fs.writeFileSync(path.join(artifacts, 'clean-ocr-install.json'), JSON.stringify(installReport, null, 2));
  try {
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1320, height: 820 });
    const setupStarted = performance.now();
    if (onboarding) {
      if (process.env.PAPERBRIDGE_CLEAN_RELEASE) assert.equal(installReport.version, process.env.PAPERBRIDGE_CLEAN_RELEASE);
      const guide = page.locator('.onboarding');
      const next = () => guide.getByRole('button', { name: 'Continue', exact: true }).click();
      await next(); await next(); await next();
      await page.exposeFunction('recordParserSetup', message => {
        if (installReport.phases.at(-1) !== message) {
          installReport.phases.push(message);
          saveInstallReport();
        }
      });
      await page.evaluate(() => window.paperBridge.onProgress(event => {
        if (event.kind === 'setup' && event.message) void window.recordParserSetup(event.message);
      }));
      const install = guide.getByRole('button', { name: 'Install MinerU', exact: true });
      await install.click();
      if (process.argv.includes('--retry-install')) {
        await guide.getByText(/Installing MinerU and its parsing components/).first().waitFor({ timeout: 12 * 60000 });
        const cancel = guide.getByRole('button', { name: 'Cancel setup', exact: true });
        await cancel.click();
        // The button changes to “Cancelling…” while the installer is still stopping.
        await install.click({ trial: true, timeout: 2 * 60000 });
        assert.equal(fs.existsSync(path.join(toolsRoot, 'mineru.installing')), false);
        assert.equal(fs.existsSync(path.join(toolsRoot, 'mineru', 'Scripts', 'mineru.exe')), false);
        installReport.cancelledBeforeActivation = true;
        saveInstallReport();
        await install.click();
        await guide.locator('.onboarding-error').waitFor({ state: 'hidden' });
      }
      const error = guide.locator('.onboarding-error');
      const timeout = 25 * 60000;
      await Promise.race([
        guide.getByRole('button', { name: 'Repair / update MinerU', exact: true }).waitFor({ timeout }),
        error.waitFor({ timeout }).then(async () => { throw Error(await error.innerText()); })
      ]);
      installReport.guideDevice = await guide.locator('.onboarding-readiness.ready').filter({ hasText: 'MinerU parser' }).locator('p').innerText();
      await next(); await next();
    } else if (installMineru) {
      await page.getByRole('button', { name: 'Local AI setup', exact: true }).click();
      await page.getByRole('button', { name: 'Install missing components', exact: true }).click();
      const setupResult = page.locator('.setup-success, .setup-error').first();
      await setupResult.waitFor({ timeout: 600000 });
      assert.equal(await setupResult.getAttribute('class'), 'setup-success', await setupResult.innerText());
      await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    }
    const setupSeconds = installMineru ? Number(((performance.now() - setupStarted) / 1000).toFixed(1)) : null;
    const configured = process.env.PAPERBRIDGE_LIVE_MINERU || '';
    const detected = await page.evaluate(async () => {
      const { settings } = await window.paperBridge.bootstrap();
      return window.paperBridge.mineruStatus(settings.mineruExecutable, settings.mineruBackend);
    });
    assert.ok(detected.compatible, detected.reason);
    if (expectDirectML || (onboarding && detected.runtime?.directml)) {
      assert.equal(detected.runtime?.directml, true, 'MinerU Auto must select a DirectML adapter');
      assert.ok(detected.runtime.devices.length > 0, 'DirectML detection must identify the adapter');
    } else if (detected.kitExecutable) {
      assert.equal(detected.runtime?.checked, true);
      assert.equal(detected.runtime.directml, false);
      if (!onboarding) assert.match(detected.runtime.description, /compatibility mode uses CPU/);
    }
    if (installMineru) {
      const expected = fs.realpathSync(path.join(toolsRoot, 'mineru', 'Scripts', 'mineru.exe'));
      assert.equal(fs.realpathSync(detected.executable), expected, 'Setup must use the just-installed parser');
      // Getting Started saves this exact path. Clearing the configured path must still discover it.
      const automatic = await page.evaluate(async () => {
        const { settings } = await window.paperBridge.bootstrap();
        return window.paperBridge.mineruStatus('', settings.mineruBackend);
      });
      assert.equal(automatic.source, 'managed');
      assert.equal(fs.realpathSync(automatic.executable), expected);
    }
    if (onboarding) {
      Object.assign(installReport, { setupSeconds, mineruVersion: detected.version, runtime: detected.runtime, source: detected.source });
      if (detected.runtime?.description) assert.ok(installReport.guideDevice.includes(detected.runtime.description), installReport.guideDevice);
      if (detected.kitExecutable) {
        const { mineru4Environment } = require('../electron/mineru-discovery.cjs');
        const hardware = execFileSync(detected.kitExecutable, ['hardware', 'info', '--json'], {
          windowsHide: true, encoding: 'utf8', timeout: 30000, env: mineru4Environment(toolsRoot, 'auto', detected.kitExecutable)
        });
        installReport.onnx = JSON.parse(hardware).runtimes?.find(runtime => runtime.name === 'onnx');
      }
      saveInstallReport();
    }
    if (fax) {
      fs.copyFileSync(path.join(__dirname, 'mac-parity', 'fax-calibration.pdf'), source);
    } else {
      const python = await mineruPython(detected.executable);
      assert.ok(python, 'The scan fixture needs the Python interpreter that owns the detected MinerU installation');
      execFileSync(python, [path.join(__dirname, 'make-scanned-pdf.py'), source]);
    }
    const started = performance.now();
    await app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }); }, source);
    if (onboarding) await page.getByRole('button', { name: 'Finish & Open PDF', exact: true }).click();
    else await page.getByRole('button', { name: 'Open PDF' }).first().click();
    await page.waitForFunction(() => /Extracted \d+ blocks|MinerU failed:|No selectable text found/.test(document.body.innerText), null, { timeout: 600000 });
    const fallback = (await page.locator('body').innerText()).match(/MinerU failed:[\s\S]*?(?=Using the original PDF|$)/);
    if (fallback) throw new Error(fallback[0].slice(-1800));
    await page.getByRole('button', { name: 'Reader', exact: true }).click();
    const readerText = (await page.locator('.block').allInnerTexts()).join('\n');
    const ocrBlock = page.locator('.reader-list .block').filter({ hasText: passage });
    await ocrBlock.getByRole('button', { name: 'Paragraph actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Translate This Paragraph', exact: true }).click();
    const translated = ocrBlock.locator('.translation-text.done');
    await translated.waitFor({ timeout: 180000 });
    const translation = await translated.innerText();
    const loadedResponse = await fetch(new URL('/api/ps', ollamaBaseURL), { signal: AbortSignal.timeout(10000) });
    assert.ok(loadedResponse.ok, `Ollama model status failed: ${loadedResponse.status}`);
    const loaded = await loadedResponse.json();
    const active = loaded.models?.find(item => item.name === model || item.model === model);
    assert.ok(active, 'Ollama did not report the translated model as loaded');
    await page.getByRole('button', { name: 'Original', exact: true }).click();
    await page.locator('.scan-notice').getByRole('button', { name: 'Open OCR Reader' }).click();
    await page.getByText(passage, { exact: false }).first().waitFor();
    const fullStarted = performance.now();
    await page.getByRole('button', { name: 'Full Translation', exact: true }).click();
    const action = contextual ? 'Translate full paper' : 'Build from Reader';
    await page.getByRole('button', { name: action, exact: true }).click();
    const completed = contextual ? 'Connected full translation finished.' : 'Structure-preserving full translation saved.';
    await page.getByText(completed, { exact: false }).waitFor({ timeout: 180000 });
    const fullSeconds = Number(((performance.now() - fullStarted) / 1000).toFixed(1));
    await page.getByRole('button', { name: 'Reader', exact: true }).click();
    assert.equal(await translated.innerText(), translation, 'Full translation must keep the existing Reader wording');
    const paperFile = fs.readdirSync(path.join(workspace, 'papers')).find(name => name.endsWith('.json'));
    await page.waitForFunction(async ({ id, contextual }) => {
      const saved = await window.paperBridge.loadPaper(id);
      if (contextual) return saved?.connectedShared === false && saved.connectedBlocks?.length &&
        saved.connectedBlocks.every(batch => batch.status === 'ok');
      return saved?.connectedShared && saved.blocks.filter(block => !block.resource).every(block => block.status === 'ok');
    }, { id: path.basename(paperFile, '.json'), contextual });
    const paper = JSON.parse(fs.readFileSync(path.join(workspace, 'papers', paperFile), 'utf8'));
    if (contextual) {
      assert.equal(paper.blocks.filter(block => !block.resource && block.status === 'ok').length, 1,
        'An independent full translation must not fill in unfinished Reader paragraphs');
      assert.ok(paper.connectedTranslation.trim());
      if (fax) assert.match(paper.connectedTranslation, /532\s*(?:nm|纳米)/i);
    } else {
      assert.ok(paper.connectedTranslation.includes(translation), 'Saved full draft must include the existing Reader translation');
    }
    if (fax) {
      assert.match(readerText, /532\s*nm/i);
      assert.match(readerText, /peak position did not change/i);
      assert.match(translation, /532\s*(?:nm|纳米)/i);
      assert.match(paper.connectedTranslation, /(?:没|未|不)[^。\n]{0,12}(?:变|移)/);
    }
    const report = {
      at: new Date().toISOString(), source, seconds: Number(((performance.now() - started) / 1000).toFixed(1)),
      extraction: paper.extraction, sourceMode: paper.sourceMode,
      pdfBlocks: paper.pdfBlocks?.length || 0, mineruBlocks: paper.mineruBlocks?.length || 0,
      readerCharacters: readerText.length, readerExcerpt: readerText.slice(0, 1200), translation,
      model, modelBytes: active.size, modelVramBytes: active.size_vram,
      autoDetectedMineru: !configured, setupSeconds, mineruVersion: detected.version, mineruRuntime: detected.runtime,
      contextual, sharedFullTranslation: paper.connectedShared, fullSeconds, ...(fax && { translatedParagraphs: paper.blocks.filter(block => !block.resource).map(block => block.translation) })
    };
    fs.writeFileSync(path.join(artifacts, fax ? 'live-fax-report.json' : 'live-ocr-report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    assert.equal(report.pdfBlocks, 0, 'The synthetic scan unexpectedly has selectable text');
    assert.equal(paper.extraction, 'MinerU', 'MinerU OCR did not complete');
    assert.ok(report.mineruBlocks > 0, 'MinerU OCR returned no readable blocks');
    assert.match(readerText, fax ? /carbon film/i : /ceramic|magnetic|calibration/i, 'Reader is missing the scanned text');
    assert.match(translation, /[\u3400-\u9fff]/, 'The OCR text was not translated to Chinese');
  } catch (error) {
    if (onboarding) {
      installReport.error = error.message;
      saveInstallReport();
    }
    throw error;
  } finally { await app.close(); }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
