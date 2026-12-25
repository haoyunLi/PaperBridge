const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { launchTestReader } = require('./launch-test-reader.cjs');
const { openWorkspaceView } = require('./sidebar-controls.cjs');
const { defaults } = require('../electron/storage.cjs');

const model = 'translategemma:4b';
const id = 'd'.repeat(64);
const examples = ['recover', 'recover', 'added', 'swapped', 'single', 'multiple', 'twice', 'cancel', 'online'];
const source = name => `During ${name} we measured $x = 1$` + (name === 'single' ? '.' : ' and $y = 2$ using `f(x)`.');
const restored = '测得 $x = 1$ 和 $y = 2$，使用 `f(x)`。';
const full = [0, 1, 2].map(index => `__PAPERBRIDGE_TOKEN_${index}__`);
const short = [0, 1, 2].map(index => `__P${index}__`);
const missing = markers => `测得 ${markers[0]} 和占位，使用 ${markers[2]}。`;

async function waitFor(check, label) {
  for (let i = 0; i < 200; i++) {
    if (await check()) return;
    await delay(50);
  }
  throw new Error('Timed out waiting for ' + label);
}

async function run() {
  const cwd = path.resolve(__dirname, '..');
  const artifacts = path.join(cwd, 'test-artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const workspace = fs.mkdtempSync(path.join(artifacts, 'markdown-recovery-'));
  const blocks = examples.map((name, index) => ({
    id: index + 1, text: source(name), sourceMarkdown: source(name), notes: [], status: 'pending'
  }));
  fs.mkdirSync(path.join(workspace, 'papers'));
  fs.writeFileSync(path.join(workspace, 'papers', id + '.json'), JSON.stringify({
    id, name: 'Protected measurements', type: 'text', sourceMode: 'mineru', extraction: 'MinerU',
    mineruMarkdown: blocks.map(block => block.sourceMarkdown).join('\n\n'), blocks,
    position: { tab: 'Reader', displayMode: 'bilingual', block: 1 }
  }));
  fs.writeFileSync(path.join(workspace, 'last-paper.json'), JSON.stringify({ id }));
  const calls = [];
  let held, cancelled = false;
  const ollama = http.createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.url === '/api/tags') return response.end(JSON.stringify({ models: [{ model }] }));
    if (request.url === '/api/ps') return response.end(JSON.stringify({ models: [] }));
    if (request.url !== '/api/generate') { response.statusCode = 404; return response.end('{}'); }
    let data = '';
    for await (const chunk of request) data += chunk;
    const { prompt } = JSON.parse(data);
    const name = /During (\w+) we measured/.exec(prompt)?.[1];
    const compact = prompt.includes(short[0]);
    calls.push({ name, compact, prompt });
    const send = answer => response.end(JSON.stringify({ done: true, response: answer }));
    if (name === 'cancel' && compact) {
      held = response;
      response.on('close', () => { cancelled = !response.writableEnded; });
      return;
    }
    if (name === 'added') return send(full.join(' ') + ' __PAPERBRIDGE_TOKEN_3__');
    if (name === 'swapped') return send(full[2] + ' ' + full[0]); // Missing one and out of order.
    if (name === 'single') return send('测得一个值。');
    if (name === 'multiple') return send('测得 ' + full[0] + '。');
    if (compact && name === 'recover') return send(`测得 ${short[0]} 和 ${short[1]}，使用 ${short[2]}。`);
    return send(missing(compact ? short : full));
  });
  await new Promise(resolve => ollama.listen(0, '127.0.0.1', resolve));
  let app, page;
  try {
    fs.writeFileSync(path.join(workspace, 'settings.json'), JSON.stringify({
      ...defaults, onboardingCompletedVersion: 1, autoCheckUpdates: false, translationModel: model,
      ollamaBaseURL: 'http://127.0.0.1:' + ollama.address().port
    }));
    app = await launchTestReader({ cwd, env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: workspace } });
    page = await app.firstWindow();
    const button = name => page.getByRole('button', { name, exact: true }).first();
    const read = () => page.evaluate(async id => (await window.paperBridge.loadPaper(id)).blocks, id);
    await openWorkspaceView(page, 'Reader');
    await button('Translate Paper').click();
    await waitFor(() => held || calls.some(call => call.name === 'online'), 'the cancellation fixture');
    const requests = name => calls.filter(call => call.name === name);
    assert.deepEqual(requests('recover').map(call => call.compact), [false, true],
      'One missing marker allows one local retry. The duplicate paragraph should use the cache.');
    const markers = prompt => prompt.match(/__P(?:APERBRIDGE_TOKEN_)?\d+__/g);
    assert.deepEqual(markers(requests('recover')[0].prompt), full);
    assert.deepEqual(markers(requests('recover')[1].prompt), short);
    for (const call of calls) assert.doesNotMatch(call.prompt, /\$x = 1\$|\$y = 2\$|`f\(x\)`/);
    for (const name of ['added', 'swapped', 'single', 'multiple']) {
      assert.deepEqual(requests(name).map(call => call.compact), [false], name + ' should never be retried');
    }
    for (const name of ['twice', 'cancel']) {
      assert.deepEqual(requests(name).map(call => call.compact), [false, true], name + ' should only retry once');
    }
    await button('Stop').click();
    await waitFor(() => cancelled, 'the compact request to abort');
    await waitFor(async () => (await read())[6].status === 'failed', 'saved block statuses');
    const saved = await read();
    for (const block of saved.slice(0, 2)) assert.equal(block.translationMarkdown, restored);
    for (const block of saved.slice(2, 7)) {
      assert.equal(block.status, 'failed');
      assert.equal(block.errorCode, 'PROTECTED_MARKDOWN_CHANGED');
      assert.ok(!block.translationMarkdown);
    }
    for (const block of saved.slice(7)) assert.equal(block.status, 'pending');
    assert.equal(requests('online').length, 0, 'Cancellation should leave subsequent blocks untouched');
    assert.deepEqual(saved.map(block => block.sourceMarkdown), examples.map(source));

    // Replace IPC before enabling the online provider. No request leaves this test.
    await app.evaluate(({ ipcMain }, answer) => {
      globalThis.testPrompts = [];
      ipcMain.removeHandler('openai:generate');
      ipcMain.handle('openai:generate', (_event, { prompt }) => {
        globalThis.testPrompts.push(prompt);
        return answer;
      });
    }, missing(full));
    await button('Settings').click();
    await page.getByRole('tab', { name: 'Models', exact: true }).click();
    await page.getByLabel('AI provider').selectOption('openai');
    const input = page.getByLabel('New OpenAI API key');
    await input.fill('paperbridge-test-only');
    await input.press('Enter');
    await page.getByText('Key saved for this Windows account', { exact: true }).waitFor();
    await page.getByLabel('Translation model ID').fill('test-model');
    await page.getByLabel('I allow this text to be sent to OpenAI for this session').check();
    await button('Close dialog').click();
    const online = page.locator('#block-9');
    await online.getByRole('button', { name: 'Paragraph actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Translate This Paragraph', exact: true }).click();
    await online.locator('.failure').getByText(/changed a protected formula/).waitFor();
    const prompts = await app.evaluate(() => globalThis.testPrompts);
    assert.equal(prompts.length, 1, 'OpenAI must not automatically retry a missing marker');
    assert.deepEqual(markers(prompts[0]), full);
    console.log('Verified one local repair, shared cache, invalid markers, failed repair, cancellation and single-request OpenAI translation.');
  } catch (error) {
    if (page && !page.isClosed()) await page.screenshot({ path: path.join(workspace, 'failure.png') }).catch(() => {});
    throw error;
  } finally {
    held?.destroy();
    ollama.closeAllConnections();
    ollama.close();
    await app?.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
