const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStore, defaults } = require('../electron/storage.cjs');
const { localOllamaURL, localServerEndpoint } = require('../electron/ollama-installation.cjs');
const { safeStoredPaper } = require('../electron/workspace-privacy.mjs');
const { snapshotPaperSettings, restorePaperSettings } = require('../src/paperSettings.mjs');

const marker = 'synthetic-credential';
const unsafe = 'https://name:' + marker + '@proxy.localhost/reader';
const valid = 'https://proxy.localhost:18234/@team/reader/';
const id = 'b'.repeat(64);
const privateSettings = { ollamaBaseURL: unsafe, openAIAPIKey: marker, openAIConsent: true, targetLanguage: 'French' };
const noPrivateData = value => assert.ok(!JSON.stringify(value).includes(marker), 'A credential was retained');
const variantKey = endpoint => JSON.stringify(['pdf', JSON.stringify([endpoint + '|style:plain', 'model', 'English', 'French'])]);
const explanationKey = JSON.stringify([1, 'English', unsafe, 'explain']);

function workspace(t) {
  const parent = path.resolve(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, 'paperbridge-private-settings-'));
  t.after(() => {
    assert.equal(path.dirname(root), parent);
    assert.ok(path.basename(root).startsWith('paperbridge-private-settings-'));
    fs.rmSync(root, { recursive: true, force: true });
  });
  fs.mkdirSync(path.join(root, 'papers'));
  const write = (file, data) => fs.writeFileSync(path.join(root, file), JSON.stringify(data));
  const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  return { root, write, read, body: path.join('papers', id + '.json') };
}

function legacyPaper(name) {
  return { id, name, sourceMode: 'pdf', updatedAt: '2024-11-22T10:00:00Z',
    blocks: [{ id: 1, text: 'A DOI with ? and # is still paper content.', translation: 'Texte.', status: 'ok',
      notes: [{ body: 'Outside reference https://example.org/?q=author' }] }],
    taskSettings: privateSettings, sourceSettings: { pdf: privateSettings, mineru: { ollamaBaseURL: valid } },
    outputVariants: { connected: {
      [variantKey(unsafe)]: { text: 'First account' }, [variantKey(unsafe + '/other')]: { text: 'Second account' },
      [variantKey(valid)]: { text: 'Local account' }
    } },
    paragraphExplanations: { [explanationKey]: { source: 'Example', output: 'An explanation.', settingsKey: explanationKey } } };
}

test('stored URLs and Ollama requests use the same loopback rules without falling back to another address', () => {
  for (const endpoint of [valid, defaults.ollamaBaseURL, 'http://[::1]:19191/proxy', 'https://127.0.0.1:2345/']) {
    assert.equal(snapshotPaperSettings({ ollamaBaseURL: endpoint }).ollamaBaseURL, endpoint);
    assert.equal(localOllamaURL(endpoint, 'api/tags').href, endpoint.replace(/\/$/, '') + '/api/tags');
  }
  for (const endpoint of [unsafe, 'http://user@localhost', 'http://localhost:4000/path?token=' + marker,
    'https://localhost/#' + marker, 'https://remote.example/path', 'http://localhost.example:5000', 'file://localhost/doc', '', 'bad address']) {
    assert.throws(() => localOllamaURL(endpoint, 'api/generate'), /local Ollama/);
    const snapshot = snapshotPaperSettings({ ollamaBaseURL: endpoint });
    const restored = restorePaperSettings({ ollamaBaseURL: valid }, snapshot);
    assert.equal(restored.ollamaBaseURL, '');
    assert.throws(() => localOllamaURL(restored.ollamaBaseURL, 'api/generate'), /local Ollama/);
    assert.throws(() => localServerEndpoint(restored.ollamaBaseURL), /local Ollama/);
  }
  assert.equal(restorePaperSettings({ ollamaBaseURL: valid }, {}).ollamaBaseURL, valid);
  assert.equal(localOllamaURL(undefined, 'api/tags').href, defaults.ollamaBaseURL + '/api/tags');
});

test('new saves omit private settings in every copy and preserve an unmodified input and local proxy', t => {
  const { root, read, body } = workspace(t);
  const store = createStore(root);
  const paper = legacyPaper('Saved');
  const before = structuredClone(paper);
  store.saveSettings(privateSettings);
  store.savePaper(paper);
  store.markPaperOpened(id);
  store.savePaper({ ...paper, name: 'Revised' });
  store.saveSettings({ ...privateSettings, ollamaBaseURL: valid });
  for (const file of ['settings.json', 'settings.json.backup', body, body + '.backup', 'last-workspace.json']) noPrivateData(read(file));
  assert.deepEqual(paper, before);
  const reopened = createStore(root);
  assert.equal(reopened.settings().ollamaBaseURL, valid);
  assert.equal(reopened.paper(id).taskSettings.ollamaBaseURL, '');
  assert.equal(reopened.paper(id).sourceSettings.mineru.ollamaBaseURL, valid);
});

test('migration cleans prior primary, recovery and latest copies independently without merging former accounts', t => {
  const { root, read, write, body } = workspace(t);
  const files = [body, body + '.backup', 'last-workspace.json'];
  for (const file of files) write(file, legacyPaper(file));
  write('last-paper.json', { id });
  write('settings.json', privateSettings);
  write('settings.json.backup', { ...privateSettings, targetLanguage: 'German' });
  const store = createStore(root);
  assert.equal(store.settings().ollamaBaseURL, '');
  assert.equal(store.paper(id).name, body);
  noPrivateData(read('settings.json'));
  noPrivateData(read('settings.json.backup'));
  assert.equal(read('settings.json.backup').targetLanguage, 'German');
  for (const file of files) {
    const saved = read(file);
    noPrivateData(saved);
    assert.equal(safeStoredPaper(saved), saved, 'a second migration is a no-op');
    assert.equal(saved.name, file);
    assert.equal(saved.updatedAt, legacyPaper(file).updatedAt);
    assert.deepEqual(saved.blocks, legacyPaper(file).blocks);
    assert.equal(saved.sourceSettings.pdf.ollamaBaseURL, '');
    assert.equal(saved.taskSettings.targetLanguage, 'French');
    assert.equal(saved.outputVariants.connected[variantKey(valid)].text, 'Local account');
    assert.deepEqual(Object.values(saved.outputVariants.connected).map(item => item.text).sort(),
      ['First account', 'Local account', 'Second account']);
    assert.equal(Object.values(saved.paragraphExplanations)[0].output, 'An explanation.');
  }
});

test('a legacy backup can recover from a malformed primary without copying its private fields to recent or rotated files', t => {
  const { root, read, write, body } = workspace(t);
  write(body, { id, blocks: [null] });
  write(body + '.backup', legacyPaper('Recovered'));
  write('settings.json', { translationModel: [] });
  write('settings.json.backup', privateSettings);
  const store = createStore(root);
  assert.equal(store.settings().targetLanguage, 'French');
  assert.equal(store.settings().ollamaBaseURL, '');
  store.markPaperOpened(id);
  const restored = store.paper(id);
  assert.equal(restored.name, 'Recovered');
  store.savePaper({ ...restored, name: 'Repaired' });
  assert.equal(read(body + '.backup').name, 'Recovered');
  for (const file of [body, body + '.backup', 'last-workspace.json', 'settings.json.backup']) noPrivateData(read(file));
});
