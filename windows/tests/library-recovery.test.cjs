const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStore, bootstrapSnapshot } = require('../electron/storage.cjs');

function workspace(t, prefix) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => {
    if (!path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep)) throw new Error('Unexpected test workspace');
    fs.rmSync(root, { recursive: true, force: true });
  });
  return root;
}

function paper(id, overrides = {}) {
  return { id, name: 'Original document.pdf', type: 'pdf', createdAt: '2026-01-01T00:00:00.000Z',
    blocks: [{ id: 1, text: 'One', status: 'ok' }, { id: 2, text: 'Two', status: 'pending' }], ...overrides };
}

test('library counts the same translatable blocks as Reader and refreshes old progress without touching the paper', t => {
  const root = workspace(t, 'paperbridge-library-progress-');
  const id = 'c'.repeat(64);
  const store = createStore(root);
  const blocks = [
    { id: 1, text: 'Body text', status: 'ok' },
    { id: 2, text: 'Figure 1', resource: true, status: 'ok' },
    { id: 3, text: 'References', heading: true },
    { id: 4, text: '[1] Brown A. Paper. 2024.', status: 'ok' },
    { id: 5, text: 'Methods', heading: true, status: 'pending' }
  ];
  store.savePaper(paper(id, { blocks }));
  store.updateLibraryMetadata({ id, title: '实验记录', tags: ['文献'] });
  const counts = entry => [entry.blockCount, entry.translatableCount, entry.translatedCount];
  assert.deepEqual(counts(store.list()[0]), [5, 2, 1]);
  const indexFile = path.join(root, 'library-index.json');
  const bodyFile = path.join(root, 'papers', id + '.json');
  const original = fs.readFileSync(bodyFile);
  const index = JSON.parse(fs.readFileSync(indexFile));
  // Simulate an existing installation with a matching paper revision and stale raw counts.
  delete index.entries[id].referenceCoverageVersion;
  delete index.entries[id].translatableCount;
  index.entries[id].translatedCount = 3;
  fs.writeFileSync(indexFile, JSON.stringify(index));
  const [refreshed] = createStore(root).list();
  assert.deepEqual(counts(refreshed), [5, 2, 1]);
  assert.equal(refreshed.name, '实验记录');
  assert.deepEqual(refreshed.tags, ['文献']);
  assert.deepEqual(counts(JSON.parse(fs.readFileSync(indexFile)).entries[id]), [5, 2, 1]);
  assert.deepEqual(fs.readFileSync(bodyFile), original);
  assert.equal(fs.existsSync(bodyFile + '.backup'), false);
  blocks[4].status = 'ok';
  store.savePaper(paper(id, { blocks }));
  assert.deepEqual(counts(createStore(root).list()[0]), [5, 2, 2]);
  store.savePaper(paper(id, { blocks: [blocks[1]] }));
  assert.deepEqual(counts(store.list()[0]), [1, 0, 0]);
});

test('resource ownership follows the saved document even if its library index is unwritable', t => {
  const root = workspace(t, 'paperbridge-library-assets-');
  const store = createStore(root);
  const id = 'a'.repeat(64);
  const resource = '0123456789abcdef';
  const snapshot = paper(id, { mineruResourceId: resource });
  fs.mkdirSync(path.join(root, 'library-index.json'));
  let committed = 0;
  const onPaperWritten = () => {
    assert.equal(store.paper(id).mineruResourceId, resource);
    committed++;
  };
  assert.throws(() => store.savePaper(snapshot, onPaperWritten));
  assert.equal(committed, 1);
  assert.throws(() => store.savePaper({ id }, onPaperWritten), /Invalid paper/);
  assert.equal(committed, 1);
});

test('legacy papers seed the independent index and later workspace saves cannot roll back labels', t => {
  const root = workspace(t, 'paperbridge-library-seed-');
  const id = 'a'.repeat(64);
  const papers = path.join(root, 'papers');
  fs.mkdirSync(papers, { recursive: true });
  fs.writeFileSync(path.join(papers, `${id}.json`), JSON.stringify(paper(id, { libraryTitle: 'Legacy label', tags: ['legacy'] })));
  const store = createStore(root);
  assert.deepEqual(store.list().map(item => [item.name, item.workspaceAvailable]), [['Legacy label', true]]);
  assert.equal(fs.existsSync(path.join(root, 'library-index.json')), true);

  const bodyBeforeLabel = fs.readFileSync(path.join(papers, `${id}.json`), 'utf8');
  store.updateLibraryMetadata({ id, title: 'Authoritative label', tags: ['review', 'important'] });
  assert.equal(fs.readFileSync(path.join(papers, `${id}.json`), 'utf8'), bodyBeforeLabel, 'metadata edit must not rewrite source workspace');
  assert.equal(store.paper(id).name, 'Original document.pdf');
  assert.equal(store.paper(id).libraryTitle, 'Authoritative label');
  assert.deepEqual(store.paper(id).tags, ['review', 'important']);

  store.savePaper({ ...paper(id), libraryTitle: 'Late stale label', tags: ['stale'], blocks: [{ id: 1, status: 'pending' }] });
  const entry = store.list()[0];
  assert.equal(entry.name, 'Authoritative label');
  assert.deepEqual(entry.tags, ['review', 'important']);
  assert.equal(entry.blockCount, 1);
  assert.equal(entry.translatedCount, 0);
  assert.equal(store.paper(id).libraryTitle, 'Authoritative label');
});

test('unreadable workspaces retain indexed labels, support index-only edits, and recover on same-ID reimport', t => {
  const root = workspace(t, 'paperbridge-library-recovery-');
  const id = 'b'.repeat(64);
  const store = createStore(root);
  store.savePaper(paper(id));
  store.savePaper(paper(id, { blocks: [{ id: 1, status: 'ok' }] }));
  store.updateLibraryMetadata({ id, title: 'Needs reimport', tags: ['damaged'] });
  const primary = path.join(root, 'papers', `${id}.json`);
  const backup = `${primary}.backup`;
  fs.writeFileSync(primary, '{broken primary');
  fs.writeFileSync(backup, '{broken backup');
  const primaryBytes = fs.readFileSync(primary, 'utf8');
  const backupBytes = fs.readFileSync(backup, 'utf8');

  let entry = bootstrapSnapshot(createStore(root), 'test').library[0];
  assert.equal(entry.name, 'Needs reimport');
  assert.deepEqual(entry.tags, ['damaged']);
  assert.equal(entry.workspaceAvailable, false);
  assert.equal(createStore(root).paper(id), null);
  const updated = createStore(root).updateLibraryMetadata({ id, title: 'Reimport requested', tags: ['damaged', 'retry'] });
  assert.equal(updated[0].workspaceAvailable, false);
  assert.equal(fs.readFileSync(primary, 'utf8'), primaryBytes);
  assert.equal(fs.readFileSync(backup, 'utf8'), backupBytes);

  fs.unlinkSync(primary);
  fs.unlinkSync(backup);
  assert.equal(createStore(root).list()[0].workspaceAvailable, false);
  assert.equal(createStore(root).paper(id), null);

  createStore(root).savePaper(paper(id, { name: 'Reimported original.pdf', tags: [] }));
  entry = createStore(root).list()[0];
  assert.equal(entry.workspaceAvailable, true);
  assert.equal(entry.name, 'Reimport requested');
  assert.deepEqual(entry.tags, ['damaged', 'retry']);
  assert.equal(createStore(root).paper(id).name, 'Reimported original.pdf');
  assert.equal(createStore(root).paper(id).libraryTitle, 'Reimport requested');
});

test('restarted snapshots and label edits skip unchanged bodies and refresh the inputs that changed', t => {
  const root = workspace(t, 'paperbridge-library-indexed-');
  const ids = ['a', 'b', 'c'].map(letter => letter.repeat(64));
  const store = createStore(root);
  for (const id of ids) store.savePaper(paper(id));
  store.markPaperOpened(ids[2]);
  const dir = path.join(root, 'papers');
  const file = id => path.join(dir, id + '.json');
  const indexFile = path.join(root, 'library-index.json');

  const exactTime = new Date(1700000000000);
  fs.utimesSync(file(ids[1]), exactTime, exactTime);
  store.list();

  const reads = [];
  const handles = new Map();
  const { openSync, closeSync, readFileSync } = fs;
  t.mock.method(fs, 'openSync', (name, ...args) => {
    const fd = openSync(name, ...args);
    handles.set(fd, name);
    return fd;
  });
  t.mock.method(fs, 'closeSync', fd => { handles.delete(fd); return closeSync(fd); });
  t.mock.method(fs, 'readFileSync', (target, ...args) => {
    const name = typeof target === 'number' ? handles.get(target) : target;
    if (typeof name === 'string' && path.dirname(name) === dir) reads.push(path.basename(name));
    return readFileSync(target, ...args);
  });

  const restarted = createStore(root);
  const first = bootstrapSnapshot(restarted, 'test');
  assert.equal(first.lastPaperId, ids[2]);
  assert.equal(first.library.length, ids.length);
  restarted.updateLibraryMetadata({ id: ids[0], title: 'Custom title', tags: ['kept'] });
  restarted.markPaperOpened(ids[1]);
  assert.deepEqual(reads, [], 'Listing, renaming and updating the last-opened marker only need index metadata');

  // A 0.2.42 index has no revision. A different body with a matching size and
  // modification time must also be recognized after an atomic external replacement.
  const index = JSON.parse(readFileSync(indexFile, 'utf8'));
  delete index.entries[ids[0]].paperRevision;
  fs.writeFileSync(indexFile, JSON.stringify(index));
  const modifiedFile = file(ids[1]);
  const stat = fs.statSync(modifiedFile);
  const prior = readFileSync(modifiedFile, 'utf8');
  const replacement = prior.replace('Original document', 'Replaced document');
  assert.equal(Buffer.byteLength(prior), Buffer.byteLength(replacement));
  fs.writeFileSync(modifiedFile + '.new', replacement);
  fs.utimesSync(modifiedFile + '.new', stat.atime, stat.mtime);
  assert.equal(fs.statSync(modifiedFile + '.new', { bigint: true }).mtimeNs, fs.statSync(modifiedFile, { bigint: true }).mtimeNs);
  fs.renameSync(modifiedFile + '.new', modifiedFile);

  const changed = bootstrapSnapshot(createStore(root), 'test');
  assert.equal(changed.lastPaperId, ids[1]);
  assert.deepEqual(reads.sort(), [ids[0] + '.json', ids[1] + '.json']);
  assert.equal(changed.library.find(entry => entry.id === ids[1]).name, 'Replaced document.pdf');
  assert.deepEqual(changed.library.find(entry => entry.id === ids[0]).tags, ['kept']);
  assert.equal(changed.library.find(entry => entry.id === ids[0]).name, 'Custom title');
  reads.length = 0;
  assert.deepEqual(bootstrapSnapshot(createStore(root), 'test'), changed);
  assert.deepEqual(reads, []);
  assert.equal(restarted.paper(ids[2]).blocks[0].text, 'One');
  assert.deepEqual(reads, [ids[2] + '.json'], 'Opening a paper still reads and validates its body');
});

test('saving after a shape-invalid primary retains the last usable body and index backups', t => {
  const root = workspace(t, 'paperbridge-library-last-valid-');
  const id = '8'.repeat(64);
  const store = createStore(root);
  store.savePaper(paper(id, { name: 'Recoverable paper', libraryTitle: 'Original label' }));
  store.updateLibraryMetadata({ id, title: 'Saved label', tags: ['saved'] });
  store.savePaper(paper(id, { name: 'Second save' }));
  const body = path.join(root, 'papers', id + '.json');
  const index = path.join(root, 'library-index.json');
  fs.writeFileSync(body, JSON.stringify(paper(id, { blocks: ['invalid'] })));
  fs.writeFileSync(index, JSON.stringify({ version: 1, entries: [] }));
  assert.equal(store.paper(id).name, 'Recoverable paper');

  store.savePaper(paper(id, { name: 'Restored paper' }));
  fs.writeFileSync(body, '{truncated');
  fs.writeFileSync(index, '{truncated');
  const recovered = createStore(root);
  assert.equal(recovered.paper(id).name, 'Recoverable paper');
  assert.equal(recovered.list()[0].name, 'Saved label');
  assert.deepEqual(recovered.list()[0].tags, ['saved']);
});

test('a corrupt index primary uses its valid backup and clearData removes both without resurrection', t => {
  const root = workspace(t, 'paperbridge-library-index-backup-');
  const id = 'c'.repeat(64);
  const store = createStore(root);
  store.savePaper(paper(id));
  store.updateLibraryMetadata({ id, title: 'Backup label', tags: ['kept'] });
  const index = path.join(root, 'library-index.json');
  fs.copyFileSync(index, `${index}.backup`);
  fs.writeFileSync(index, '{broken index');
  assert.equal(createStore(root).list()[0].name, 'Backup label');
  createStore(root).clearData();
  assert.equal(fs.existsSync(index), false);
  assert.equal(fs.existsSync(`${index}.backup`), false);
  assert.deepEqual(createStore(root).list(), []);
});

test('explicit paper and metadata writes report index failures without pretending labels are durable', t => {
  const root = workspace(t, 'paperbridge-library-write-failure-');
  const id = 'd'.repeat(64);
  fs.mkdirSync(root, { recursive: true });
  const blockedIndex = path.join(root, 'library-index.json');
  fs.mkdirSync(blockedIndex);
  const store = createStore(root);
  assert.throws(() => store.savePaper(paper(id)), /EISDIR|EPERM|EEXIST/);
  assert.equal(store.paper(id).name, 'Original document.pdf', 'body write happens before the failed index write');
  fs.rmSync(blockedIndex, { recursive: true, force: true });
  const recovered = createStore(root).list();
  assert.equal(recovered[0].id, id);
  assert.equal(recovered[0].workspaceAvailable, true);

  const index = path.join(root, 'library-index.json');
  fs.copyFileSync(index, `${index}.backup`);
  fs.unlinkSync(index);
  fs.mkdirSync(index);
  assert.throws(() => store.updateLibraryMetadata({ id, title: 'Must not appear', tags: ['lost'] }), /EISDIR|EPERM|EEXIST/);
  fs.rmSync(index, { recursive: true, force: true });
  assert.equal(store.list()[0].name, 'Original document.pdf');
  assert.deepEqual(store.list()[0].tags, []);
});

test('invalid legacy JSON shapes and block collections fall back only to a valid matching backup', t => {
  const root = workspace(t, 'paperbridge-library-invalid-');
  const papers = path.join(root, 'papers');
  fs.mkdirSync(papers, { recursive: true });
  fs.writeFileSync(path.join(papers, `${'e'.repeat(64)}.json`), 'null');
  fs.writeFileSync(path.join(papers, `${'f'.repeat(64)}.json`), '[]');
  fs.writeFileSync(path.join(papers, `${'1'.repeat(64)}.json`), JSON.stringify({ id: '2'.repeat(64), name: 'Wrong ID' }));
  const recoverableId = '3'.repeat(64);
  const recoverablePath = path.join(papers, `${recoverableId}.json`);
  fs.writeFileSync(recoverablePath, JSON.stringify({ id: recoverableId, name: 'Broken primary', blocks: 'broken' }));
  fs.writeFileSync(`${recoverablePath}.backup`, JSON.stringify(paper(recoverableId, { name: 'Valid backup.pdf' })));
  const store = createStore(root);
  assert.deepEqual(store.list().map(item => item.id), [recoverableId]);
  assert.equal(store.paper(recoverableId).name, 'Valid backup.pdf');
});

test('invalid blocks cannot be opened or overwrite an existing workspace', t => {
  const root = workspace(t, 'paperbridge-library-invalid-blocks-');
  const id = '4'.repeat(64);
  const store = createStore(root);
  store.savePaper(paper(id));
  store.updateLibraryMetadata({ id, title: 'Keep label', tags: ['keep'] });
  store.markPaperOpened(id);
  const primary = path.join(root, 'papers', `${id}.json`);
  const index = path.join(root, 'library-index.json');
  const primaryBefore = fs.readFileSync(primary, 'utf8');
  const indexBefore = fs.readFileSync(index, 'utf8');

  assert.throws(() => store.savePaper({ ...paper(id), blocks: 'broken' }), /Invalid paper workspace/);
  assert.throws(() => store.savePaper({ ...paper(id), blocks: [null] }), /Invalid paper workspace/);
  assert.equal(fs.readFileSync(primary, 'utf8'), primaryBefore);
  assert.equal(fs.readFileSync(index, 'utf8'), indexBefore);

  fs.writeFileSync(primary, JSON.stringify({ id, name: 'Broken workspace', blocks: [null] }));
  const backup = `${primary}.backup`;
  if (fs.existsSync(backup)) fs.unlinkSync(backup);
  assert.equal(store.paper(id).blocks[0].text, 'One', 'The recently opened paper can still recover independently');
  fs.writeFileSync(path.join(root, 'last-workspace.json'), JSON.stringify({ id, blocks: [null] }));
  assert.equal(store.paper(id), null);
  assert.equal(store.list()[0].workspaceAvailable, false);
  assert.equal(store.lastPaperId(), null);
  assert.throws(() => store.markPaperOpened(id), /could not be loaded/);
});

test('malformed nested paragraph fields cannot displace a usable snapshot or crash summary restoration', t => {
  const { reviewSavedReferenceCoverage } = require('../src/references.mjs');
  const root = workspace(t, 'paperbridge-broken-paragraph-');
  const id = '6'.repeat(64);
  const file = path.join(root, 'papers', id + '.json');
  const store = createStore(root);
  store.savePaper(paper(id, { summary: { text: 'Summary' } }));
  store.markPaperOpened(id);
  const good = store.paper(id);
  for (const invalid of [{ text: {} }, { translation: 12 }, { notes: {} }, { highlights: [null] }]) {
    const broken = { ...good, blocks: [{ ...good.blocks[0], ...invalid }] };
    assert.throws(() => store.savePaper(broken), /Invalid paper workspace/);
    fs.writeFileSync(file, JSON.stringify(broken));
    assert.deepEqual(reviewSavedReferenceCoverage(createStore(root).paper(id)).blocks, good.blocks);
    store.savePaper(good);
    assert.equal(fs.existsSync(file + '.backup'), false);
  }
});

test('an older index backup recovers its labels alongside a newer paper found only as a backup', t => {
  const root = workspace(t, 'paperbridge-backup-only-');
  const first = '7'.repeat(64), second = '8'.repeat(64);
  const store = createStore(root);
  store.savePaper(paper(first));
  store.updateLibraryMetadata({ id: first, title: 'Reading group', tags: ['Friday'] });
  store.savePaper(paper(second, { name: 'New findings' }));
  const file = path.join(root, 'papers', second + '.json');
  fs.renameSync(file, file + '.backup');
  fs.writeFileSync(path.join(root, 'library-index.json'), '{interrupted');
  const restarted = createStore(root);
  const entries = restarted.list();
  assert.equal(entries.length, 2);
  assert.equal(entries.find(item => item.id === first).name, 'Reading group');
  assert.deepEqual(entries.find(item => item.id === first).tags, ['Friday']);
  assert.ok(entries.find(item => item.id === second).workspaceAvailable);
  assert.equal(restarted.paper(second).name, 'New findings');
  assert.equal(createStore(root).list().length, 2);
});

test('read-time legacy index migration stays available and exposes a retryable persistence warning', t => {
  const root = workspace(t, 'paperbridge-library-read-warning-');
  const id = '5'.repeat(64);
  const papers = path.join(root, 'papers');
  fs.mkdirSync(papers, { recursive: true });
  fs.writeFileSync(path.join(papers, `${id}.json`), JSON.stringify(paper(id, { libraryTitle: 'Legacy label', tags: ['legacy'] })));
  const blockedIndex = path.join(root, 'library-index.json');
  fs.mkdirSync(blockedIndex);
  const store = createStore(root);

  const list = store.list();
  assert.equal(list[0].name, 'Legacy label');
  assert.equal(list[0].workspaceAvailable, true);
  assert.match(store.libraryPersistenceWarning(), /labels and metadata were not persisted.*retry/i);
  const snapshot = bootstrapSnapshot(store, 'test');
  assert.equal(snapshot.library[0].id, id);
  assert.match(snapshot.libraryPersistenceWarning, /labels and metadata were not persisted.*retry/i);

  fs.rmSync(blockedIndex, { recursive: true, force: true });
  assert.equal(store.list()[0].id, id);
  assert.equal(store.libraryPersistenceWarning(), '');
  assert.equal(fs.existsSync(blockedIndex), true);
});
