const { revealSidebarSource, openWorkspaceView, openPasteText, loadPastedText } = require('./sidebar-controls.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchTestReader } = require('./launch-test-reader.cjs');

async function waitFor(predicate, label, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try { if (await predicate()) return; } catch { /* settings may still be saving */ }
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function run() {
  const root = path.resolve(__dirname, '..');
  const artifacts = path.join(root, 'test-artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const workspace = fs.mkdtempSync(path.join(artifacts, 'openai-settings-'));
  fs.writeFileSync(path.join(workspace, 'settings.json'), JSON.stringify({ onboardingCompletedVersion: 1, autoCheckUpdates: false }));
  const keyFile = path.join(workspace, 'openai-key.bin');
  const apiKey = 'paperbridge-e2e-api-key-placeholder';
  let app;
  let page;

  async function launch() {
    app = await launchTestReader({ cwd: root, env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: workspace }, timeout: 30000 });
    page = await app.firstWindow();
    await page.locator('.header').waitFor({ timeout: 20000 });
  }
  async function openModels() {
    await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
    await page.getByRole('tab', { name: 'Models', exact: true }).click();
  }

  try {
    await launch();
    await openModels();
    const provider = page.getByRole('status', { name: 'Current AI service' });
    const revoke = page.getByRole('button', { name: 'Revoke OpenAI consent', exact: true });
    assert.equal(await provider.innerText(), 'Local Ollama');
    await page.getByLabel('AI provider').selectOption('openai');
    assert.equal(await provider.innerText(), 'OpenAI Paused');
    assert.equal(await revoke.count(), 0);
    const input = page.getByLabel('New OpenAI API key');
    await input.fill('invalid fixture with spaces');
    await input.press('Enter');
    await page.getByRole('alert').filter({ hasText: 'without spaces or line breaks' }).waitFor();
    assert.equal(await input.inputValue(), '', 'Failed submissions also clear the password field');
    assert.equal(fs.existsSync(keyFile), false);
    await input.fill(apiKey);
    await input.press('Enter');
    await page.getByText('Key saved for this Windows account', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('New OpenAI API key').inputValue(), '');
    assert.equal(fs.existsSync(keyFile), true);
    assert.equal(fs.readFileSync(keyFile).includes(Buffer.from(apiKey)), false, 'The API key must not be stored as plaintext');
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('openai:models');
      ipcMain.handle('openai:models', () => new Promise(resolve => { globalThis.finishModelList = () => resolve(['fixture-discovered-model']); }));
    });
    await input.fill('replacement-fixture');
    await page.getByRole('button', { name: 'Refresh available models', exact: true }).click();
    await page.getByRole('button', { name: 'Refreshing…', exact: true }).waitFor();
    assert.ok(await input.isDisabled());
    assert.ok(await page.getByRole('button', { name: 'Replace saved key', exact: true }).isDisabled());
    assert.ok(await page.getByRole('button', { name: 'Remove key', exact: true }).isDisabled());
    await waitFor(() => app.evaluate(() => typeof globalThis.finishModelList === 'function'), 'fixture model list request');
    await app.evaluate(() => globalThis.finishModelList());
    await page.getByRole('status').filter({ hasText: 'Found 1 model IDs' }).waitFor();
    await page.getByRole('button', { name: 'Replace saved key', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Key saved with Windows credential encryption' }).waitFor();
    assert.equal(await input.inputValue(), '');
    assert.equal(await page.getByRole('option', { name: 'fixture-discovered-model' }).count(), 0);
    const consent = page.getByLabel('I allow this text to be sent to OpenAI for this session');
    await consent.check();
    await revoke.waitFor();
    await consent.uncheck();
    await page.getByText('OpenAI text access is paused.', { exact: true }).waitFor();
    assert.equal(await revoke.count(), 0);
    await consent.check();
    await page.getByText('OpenAI text access is enabled for this app session.', { exact: true }).waitFor();
    assert.equal(await page.locator('.service').textContent(), '● OpenAI Online');
    await page.getByLabel('Translation model ID').fill('gpt-translation-fixture');
    await page.getByRole('button', { name: 'Use translation model for all tasks', exact: true }).click();
    await page.getByRole('tab', { name: 'Reading', exact: true }).click();
    await page.getByLabel('Target language').selectOption('English');
    await page.getByLabel('Optional translation instructions').fill('Use concise academic Chinese.');
    await waitFor(() => {
      const saved = JSON.parse(fs.readFileSync(path.join(workspace, 'settings.json'), 'utf8'));
      return saved.aiProvider === 'openai' && saved.openAIQuickLookupModel === 'gpt-translation-fixture' && saved.translationStyleGuide === 'Use concise academic Chinese.';
    }, 'OpenAI settings save');
    const savedText = fs.readFileSync(path.join(workspace, 'settings.json'), 'utf8');
    assert.doesNotMatch(savedText, /paperbridge-e2e-api-key|openAIConsent|isOpenAIOptInConfirmed/);
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await app.evaluate(({ ipcMain }) => {
      globalThis.__paperBridgeOpenAIRequests = [];
      globalThis.__paperBridgeSummaryRequests = [];
      ipcMain.removeHandler('openai:generate');
      ipcMain.handle('openai:generate', (_event, payload) => {
        if (payload.prompt.startsWith('Summarize this academic paper excerpt')) {
          globalThis.__paperBridgeSummaryRequests.push(payload);
          return JSON.stringify({ claims: [
            { text: 'This is an example.', sources: [{ paragraphID: 2, quote: 'This is a fictional practice document' }] },
            { text: 'An unsupported claim.', sources: [
              { paragraphID: 2, quote: 'This sentence never appeared in the document.' },
              { paragraphID: 4, quote: 'Neither did this second candidate quotation.' }
            ] }
          ] });
        }
        globalThis.__paperBridgeOpenAIRequests.push(payload);
        return '在线测试译文';
      });
    });
    await revealSidebarSource(page);
    await page.getByRole('button', { name: 'Try a Practice Paper', exact: true }).first().click();
    await page.getByText('No summary yet', { exact: true }).waitFor();
    assert.doesNotMatch(await page.locator('.summary-view').innerText(), /using your local model/i);
    assert.equal((await app.evaluate(() => globalThis.__paperBridgeOpenAIRequests)).length, 0);
    // A single same-language batch needs no merging or translation. Invalid
    // quotes must not cause additional paid requests to recover citations.
    await page.getByRole('button', { name: 'Generate summary', exact: true }).click();
    const claims = page.locator('.evidence-claim');
    await claims.nth(1).waitFor();
    assert.match(await claims.first().innerText(), /1 exact source passage/);
    assert.match(await claims.nth(1).innerText(), /No source link validated/);
    assert.equal(await claims.nth(1).getByRole('button', { includeHidden: true }).count(), 0);
    assert.equal(await app.evaluate(() => globalThis.__paperBridgeSummaryRequests.length), 1);
    assert.equal(await app.evaluate(() => globalThis.__paperBridgeOpenAIRequests.length), 0, 'Invalid citations must not trigger a billable retry');
    const regenerate = page.getByRole('button', { name: 'Regenerate', exact: true });
    await regenerate.click();
    const repeatSummary = page.getByRole('dialog', { name: 'Regenerate summary?', exact: true });
    await repeatSummary.getByText(/additional charges/).waitFor();
    await page.keyboard.press('Control+Enter');
    await repeatSummary.getByRole('button', { name: 'Keep saved result' }).click();
    assert.equal(await app.evaluate(() => globalThis.__paperBridgeSummaryRequests.length), 1);
    await regenerate.click();
    await repeatSummary.getByRole('button', { name: 'Regenerate with OpenAI' }).click();
    await waitFor(() => app.evaluate(() => globalThis.__paperBridgeSummaryRequests.length === 2), 'explicit summary regeneration');
    await waitFor(() => regenerate.isEnabled(), 'regenerated summary');
    await openModels();
    await page.getByRole('tab', { name: 'Reading', exact: true }).click();
    await page.getByLabel('Target language').selectOption('Simplified Chinese');
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await page.getByRole('button', { name: 'Reader', exact: true }).click();
    const firstBlock = page.locator('#block-1');
    await firstBlock.getByTitle('Translate heading').click();
    await firstBlock.getByText('在线测试译文', { exact: true }).waitFor();
    const requests = await app.evaluate(() => globalThis.__paperBridgeOpenAIRequests);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].model, 'gpt-translation-fixture');
    assert.match(requests[0].prompt, /as a complete item/);
    assert.match(requests[0].system, /Document title.*Welcome to PaperBridge/);
    assert.match(requests[0].system, /Use concise academic Chinese/);

    const repeatBlock = page.locator('#block-4');
    const translateParagraph = async (saved = false) => {
      await repeatBlock.getByRole('button', { name: 'Paragraph actions', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Translate This Paragraph', exact: true }).click();
      await page.locator('.reader-list').getByText(saved ? /already has a saved translation/ : /Translation pass finished/).waitFor();
    };
    await translateParagraph();
    await repeatBlock.locator('.translation-text.done').filter({ hasText: '在线测试译文' }).waitFor();
    await translateParagraph(true);
    await repeatBlock.getByRole('button', { name: 'Paragraph actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Generate New Translation', exact: true }).click();
    const repeatParagraph = page.getByRole('dialog', { name: 'Regenerate paragraph?' });
    await repeatParagraph.getByText(/this paragraph to OpenAI again/).waitFor();
    await repeatParagraph.getByRole('button', { name: 'Keep saved result' }).click();
    assert.equal(await app.evaluate(() => globalThis.__paperBridgeOpenAIRequests.length), 2, 'the same successful paragraph must not send a duplicate online request');
    const explainBlock = repeatBlock.getByRole('button', { name: 'Explain full paragraph', exact: true });
    const explanation = page.locator('.paragraph-explanation');
    const explain = explanation.getByRole('button', { name: 'Explain full paragraph', exact: true });
    await explainBlock.click();
    await explain.click();
    await explanation.getByText('在线测试译文', { exact: true }).waitFor();
    await explain.click();
    assert.equal(await app.evaluate(() => globalThis.__paperBridgeOpenAIRequests.length), 3, 'A saved paragraph explanation must not submit the same text again.');

    await app.evaluate(({ ipcMain }) => {
      globalThis.__paperBridgeOpenAIRequests = [];
      ipcMain.removeHandler('openai:generate');
      ipcMain.handle('openai:generate', (_event, payload) => {
        globalThis.__paperBridgeOpenAIRequests.push(payload);
        return globalThis.__paperBridgeOpenAIRequests.length === 1 ? 'expanded context '.repeat(12) : '在线选区缓存译文';
      });
    });
    const selectFirstSentence = () => page.locator('#block-2 .source-text').evaluate(element => {
      const range = document.createRange();
      range.setStart(element.firstChild, 0);
      range.setEnd(element.firstChild, element.textContent.indexOf('.') + 1);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    await selectFirstSentence();
    const inspector = page.locator('.inspector');
    await inspector.getByRole('button', { name: 'Translate', exact: true }).click();
    await inspector.getByRole('alert').filter({ hasText: 'The model expanded the selection instead of translating it. Retry with another model.' }).waitFor();
    const selectionRequests = await app.evaluate(() => globalThis.__paperBridgeOpenAIRequests);
    assert.equal(selectionRequests.length, 1, 'One selection click must not trigger a billable retry');
    assert.match(selectionRequests[0].prompt, /PAPERBRIDGE_CONTEXT_DO_NOT_TRANSLATE/);
    assert.equal(await inspector.locator('.inspector-result.translate').count(), 0, 'An overexpanded OpenAI answer must not be displayed as a translation');
    await inspector.getByRole('button', { name: 'Translate', exact: true }).click();
    await inspector.getByText('在线选区缓存译文', { exact: true }).waitFor();
    await page.keyboard.press('Escape');

    // Revoking online consent while a multi-block pass is waiting must cancel
    // the renderer task and prevent the next paragraph from being submitted.
    await app.evaluate(({ ipcMain }) => {
      globalThis.__paperBridgeOpenAIRequests = [];
      globalThis.__paperBridgeDelayedRequests = [];
      ipcMain.removeHandler('openai:generate');
      ipcMain.handle('openai:generate', (_event, payload) => {
        globalThis.__paperBridgeOpenAIRequests.push(payload);
        return new Promise(resolve => { globalThis.__paperBridgeDelayedRequests.push(resolve); });
      });
    });
    await page.getByRole('button', { name: 'Resume Translation', exact: true }).click();
    await waitFor(async () => (await app.evaluate(() => globalThis.__paperBridgeOpenAIRequests.length)) === 1, 'delayed OpenAI request');
    await selectFirstSentence();
    await inspector.getByRole('button', { name: 'Explain', exact: true }).click();
    await waitFor(async () => (await app.evaluate(() => globalThis.__paperBridgeDelayedRequests.length)) === 2, 'independent OpenAI lookup');
    await openModels();
    const localData = page.getByRole('tab', { name: 'Local Data', exact: true });
    await localData.click();
    assert.equal(await provider.innerText(), 'OpenAI Online');
    await revoke.press('Enter');
    await revoke.waitFor({ state: 'detached' });
    assert.equal(await provider.innerText(), 'OpenAI Paused');
    assert.ok(await localData.evaluate(tab => tab === document.activeElement));
    await page.getByRole('tab', { name: 'Models', exact: true }).click();
    assert.equal(await consent.isChecked(), false);
    await page.getByText('OpenAI text access is paused.', { exact: true }).waitFor();
    await app.evaluate(() => {
      for (const finish of globalThis.__paperBridgeDelayedRequests) finish('不得保存的迟到译文');
    });
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await page.getByRole('button', { name: 'Set up translation', exact: true }).waitFor();
    assert.equal(await app.evaluate(() => globalThis.__paperBridgeOpenAIRequests.length), 2, 'Consent revocation must stop both requests and the remaining queue');
    assert.equal(await page.getByText('不得保存的迟到译文', { exact: true }).count(), 0, 'A cancelled late response must be discarded');
    await page.getByRole('button', { name: 'Paper', exact: true }).click();
    await inspector.locator('blockquote').waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Reader', exact: true }).click();
    await selectFirstSentence();
    await inspector.getByText('在线选区缓存译文', { exact: true }).waitFor();
    assert.equal(await app.evaluate(() => globalThis.__paperBridgeOpenAIRequests.length), 2, 'Reselecting a cached online result must not send text while consent is paused');
    await explainBlock.click();
    await explain.click();
    await explanation.getByText('在线测试译文', { exact: true }).waitFor();
    assert.equal(await page.getByRole('dialog').count(), 0, 'Opening a saved explanation works without renewing cloud consent.');
    assert.equal(await app.evaluate(() => globalThis.__paperBridgeOpenAIRequests.length), 2);

    // A provider-wide authorization/quota/model failure is not a paragraph
    // error: the batch must stop after one request instead of repeating it.
    await openModels();
    await consent.check();
    await page.getByText('OpenAI text access is enabled for this app session.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await app.evaluate(({ ipcMain }) => {
      globalThis.__paperBridgeOpenAIRequests = [];
      ipcMain.removeHandler('openai:generate');
      ipcMain.handle('openai:generate', (_event, payload) => {
        globalThis.__paperBridgeOpenAIRequests.push(payload);
        throw new Error('OpenAI rate or usage limit was reached. Review usage and billing, then retry.');
      });
    });
    await page.getByRole('button', { name: 'Resume Translation', exact: true }).click();
    await page.locator('.notice.error').filter({ hasText: 'OpenAI rate or usage limit was reached. Review usage and billing, then retry.' }).waitFor();
    await page.getByRole('button', { name: 'Resume Translation', exact: true }).waitFor();
    assert.equal(await app.evaluate(() => globalThis.__paperBridgeOpenAIRequests.length), 1, 'A global OpenAI failure must stop the remaining queue');

    await app.evaluate(({ ipcMain }) => {
      globalThis.fullRequests = 0;
      ipcMain.removeHandler('openai:generate');
      ipcMain.handle('openai:generate', () => { globalThis.fullRequests++; return '已保存的完整译文'; });
    });
    await openWorkspaceView(page, 'Full Translation');
    await page.getByRole('button', { name: 'Translate full paper', exact: true }).click();
    await regenerate.waitFor();
    const fullRequests = await app.evaluate(() => globalThis.fullRequests);
    assert.ok(fullRequests > 0);
    await regenerate.click();
    const repeatTranslation = page.getByRole('dialog', { name: 'Regenerate full translation?' });
    await repeatTranslation.getByText(/additional charges/).waitFor();
    await page.keyboard.press('Escape');
    await repeatTranslation.waitFor({ state: 'hidden' });
    assert.equal(await app.evaluate(() => globalThis.fullRequests), fullRequests);
    await openWorkspaceView(page, 'Reader');

    // Failure in one chunk must not charge for the completed first chunk again.
    await app.evaluate(({ ipcMain }) => {
      globalThis.chunkPrompts = [];
      ipcMain.removeHandler('openai:generate');
      ipcMain.handle('openai:generate', (_event, payload) => {
        globalThis.chunkPrompts.push(payload.prompt);
        if (globalThis.chunkPrompts.length === 2) throw new Error('Interrupted excerpt.');
        return globalThis.chunkPrompts.length === 1 ? '第一小段' : '第二小段';
      });
    });
    const draft = await openPasteText(page);
    const first = 'The first instrument was calibrated with ' + 'careful measurements '.repeat(52).trim() + '.';
    const second = 'The second observation also required ' + 'independent measurements '.repeat(45).trim() + '.';
    await draft.fill('Methods\n\n' + first + ' ' + second);
    await loadPastedText(page, { view: 'Reader' });
    const longBlock = page.locator('.reader-list [data-block-status]').filter({ hasText: 'The first instrument' });
    await longBlock.getByRole('button', { name: 'Paragraph actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Translate This Paragraph', exact: true }).click();
    await longBlock.getByRole('button', { name: 'Retry this paragraph', exact: true }).click();
    await longBlock.getByText('第一小段 第二小段', { exact: true }).waitFor();
    const chunks = await app.evaluate(() => globalThis.chunkPrompts);
    assert.equal(chunks.length, 3);
    assert.match(chunks[0], /The first instrument/);
    assert.match(chunks[1], /The second observation/);
    assert.equal(chunks[1], chunks[2], 'Only the interrupted chunk is retried');
    await page.locator('.library-row').getByText(/Welcome to PaperBridge/).first().click();
    await firstBlock.getByText('在线测试译文', { exact: true }).waitFor();

    await openModels();
    await page.getByLabel('AI provider').selectOption('ollama');
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await firstBlock.getByTitle('Translate heading', { exact: true }).waitFor();
    assert.equal(await firstBlock.getAttribute('data-heading-status'), 'pending');
    assert.equal(await firstBlock.locator('.translation-text').count(), 0, 'the local variant must not display the saved OpenAI heading translation');
    await openModels();
    await page.getByLabel('AI provider').selectOption('openai');
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await firstBlock.getByText('在线测试译文', { exact: true }).waitFor();
    await app.close(); app = null;

    const legacyId = 'a'.repeat(64);
    fs.writeFileSync(path.join(workspace, 'papers', `${legacyId}.json`), JSON.stringify({
      id: legacyId, name: 'Legacy local paper', type: 'text', updatedAt: new Date().toISOString(),
      taskSettings: { translationModel: 'legacy-local-model', sourceLanguage: 'English', targetLanguage: 'Simplified Chinese' },
      position: { tab: 'Reader', block: 1 },
      blocks: [{ id: 1, text: 'This paper predates provider settings.', translation: '旧版本地译文', status: 'ok' }]
    }));
    await launch();
    const legacyBlock = page.locator('#block-1');
    assert.equal(await page.locator('.service').textContent(), '● OpenAI Paused');
    await page.getByRole('button', { name: 'Set up translation', exact: true }).click();
    const modelsTab = page.getByRole('tab', { name: 'Models', exact: true });
    await modelsTab.waitFor();
    assert.equal(await modelsTab.getAttribute('aria-selected'), 'true');
    await page.getByText('Allow sending text to OpenAI for this session in Settings > Models.').waitFor();
    await page.getByText('Key saved for this Windows account', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('I allow this text to be sent to OpenAI for this session').isChecked(), false, 'Online consent must not survive restart');
    assert.equal(await page.getByLabel('Translation model ID').inputValue(), 'gpt-translation-fixture');
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await page.getByRole('button', { name: 'Reader', exact: true }).click();
    await page.locator('#block-1').getByText('在线测试译文', { exact: true }).waitFor();
    await page.locator('.library-row').getByText('Legacy local paper', { exact: true }).click();
    await legacyBlock.getByText('This paper predates provider settings.', { exact: true }).waitFor();
    await legacyBlock.getByText('AWAITING TRANSLATION', { exact: true }).waitFor();
    await openModels();
    await page.getByLabel('AI provider').selectOption('ollama');
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await legacyBlock.getByText('旧版本地译文', { exact: true }).waitFor();
    await openModels();
    await page.getByLabel('AI provider').selectOption('openai');
    await page.getByLabel('I allow this text to be sent to OpenAI for this session').check();
    await page.getByText('OpenAI text access is enabled for this app session.', { exact: true }).waitFor();
    // Omitting the request ID safely probes the real main-process gate before
    // any network call. The error changes only when the gate is closed.
    const probeConsent = () => page.evaluate(() => window.paperBridge.generateOpenAI({}).catch(error => error.message));
    assert.match(await probeConsent(), /Invalid OpenAI request/);
    await page.getByRole('tab', { name: 'Local Data', exact: true }).click();
    await page.getByRole('button', { name: 'Remove all saved PaperBridge data…', exact: true }).click();
    await page.getByRole('button', { name: 'Remove saved data', exact: true }).click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await waitFor(() => JSON.parse(fs.readFileSync(path.join(workspace, 'settings.json'), 'utf8')).aiProvider === 'ollama', 'local settings reset');
    assert.equal(fs.existsSync(keyFile), true, 'Clearing workspaces must retain the separately managed API key');
    assert.match(await probeConsent(), /Nothing was sent/, 'Clearing workspaces must revoke main-process online consent');
    await openModels();
    await page.getByLabel('AI provider').selectOption('openai');
    await page.getByText('Key saved for this Windows account', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Remove key', exact: true }).click();
    await page.getByText('No saved API key', { exact: true }).waitFor();
    assert.equal(fs.existsSync(keyFile), false);
    console.log('OpenAI settings verified: DPAPI key, explicit models, single-request selection, consent cancellation, quota stop, legacy variants, restart and data-clear revocation.');
  } finally {
    if (app) await app.close().catch(() => {});
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
