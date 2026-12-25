const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { withWindowsReadLock } = require('./windows-read-lock.cjs');
const { createStore, safeId, bootstrapSnapshot } = require('../electron/storage.cjs');
const { vendorOf } = require('../electron/hardware.cjs');

function temporaryWorkspace(t, prefix) {
  const parent = path.resolve(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, prefix));
  t.after(() => {
    if (path.dirname(path.resolve(root)) !== parent || !path.basename(root).startsWith(prefix)) throw Error('Unexpected fixture path');
    fs.rmSync(root, { recursive: true, force: true });
  });
  return root;
}

test('settings, glossary and recent papers recover valid backups and never replace them with malformed records', t => {
  const root = temporaryWorkspace(t, 'paperbridge-recover-metadata-');
  const store = createStore(root);
  const first = 'a'.repeat(64), second = 'b'.repeat(64);
  for (const id of [first, second]) store.savePaper({ id, blocks: [] });
  const settings = { translationModel: 'local:4b', autoCheckUpdates: false, lineHeight: 1.6 };
  const glossary = [{ source: 'current', target: '电流' }];
  const opened = '2026-01-02T03:04:05.000Z';
  const recent = { id: first, openedAt: { [first]: opened } };
  const write = (name, value) => fs.writeFileSync(path.join(root, name), JSON.stringify(value));
  const backup = name => JSON.parse(fs.readFileSync(path.join(root, name + '.backup')));
  write('settings.json.backup', settings);
  write('glossary.json.backup', glossary);
  write('last-paper.json.backup', recent);
  for (const [badSettings, badTerms, badRecent] of [
    [[], {}, null],
    [{ translationModel: 4 }, [{ source: 'invalid', target: 7 }], { id: 'not a checksum' }],
    [{ setupComponents: [] }, [null, ...glossary], { id: second, openedAt: [] }]
  ]) {
    write('settings.json', badSettings);
    write('glossary.json', badTerms);
    write('last-paper.json', badRecent);
    const reopened = createStore(root);
    const state = bootstrapSnapshot(reopened, 'test');
    assert.equal(state.settings.translationModel, settings.translationModel);
    assert.equal(state.settings.autoCheckUpdates, false);
    assert.equal(state.settings.lineHeight, 1.6);
    assert.deepEqual(state.glossary, glossary);
    assert.equal(state.lastPaperId, first);
    assert.equal(state.library[0].lastOpened, opened);
    assert.equal(reopened.lastPaperId(), first);
    reopened.saveSettings({ ...state.settings, translationModel: 'new:4b' });
    reopened.saveGlossary([...glossary, { source: 'voltage', target: '电压' }]);
    reopened.markPaperOpened(second);
    assert.equal(reopened.lastPaperId(), second);
    assert.equal(reopened.list().find(entry => entry.id === first).lastOpened, opened);
    assert.deepEqual(backup('settings.json'), settings);
    assert.deepEqual(backup('glossary.json'), glossary);
    assert.deepEqual(backup('last-paper.json'), recent);
  }
});

test('partial records without a usable backup preserve readable values and a repeated save keeps the previous version', t => {
  const root = temporaryWorkspace(t, 'paperbridge-partial-records-');
  const store = createStore(root);
  const term = { source: 'signal', target: '信号' };
  const file = path.join(root, 'glossary.json');
  fs.writeFileSync(file, JSON.stringify([term, { source: 'no target' }]));
  fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify({ sourceLanguage: 'Japanese', translationModel: [] }));
  const id = 'e'.repeat(64);
  store.savePaper({ id, blocks: [] });
  fs.writeFileSync(path.join(root, 'last-paper.json'), JSON.stringify({ id, openedAt: 'damaged' }));
  assert.equal(store.lastPaperId(), id);
  assert.deepEqual(store.glossary(), [term]);
  assert.equal(store.settings().sourceLanguage, 'Japanese');
  assert.equal(store.settings().translationModel, 'translategemma:4b');
  assert.throws(() => store.saveGlossary([null]), /Invalid terminology list/);
  store.saveGlossary([term]);
  const revised = [{ ...term, target: '信号量' }];
  store.saveGlossary(revised);
  store.saveGlossary(revised);
  assert.deepEqual(JSON.parse(fs.readFileSync(file + '.backup')), [term]);
  assert.deepEqual(createStore(root).glossary(), revised);
});

test('a Windows sharing violation preserves the paper and a brief lock clears within one save', { skip: process.platform !== 'win32', timeout: 20000 }, async t => {
  const root = temporaryWorkspace(t, 'paperbridge-save-lock-');
  const store = createStore(root);
  const id = 'e'.repeat(64);
  const original = { id, name: 'Field notes', blocks: [], position: { paragraph: 3 }, notes: ['original'] };
  const edited = { ...original, position: { paragraph: 8 }, notes: ['edited'] };
  const primary = path.join(root, 'papers', id + '.json');
  store.savePaper(original);
  const before = fs.readFileSync(primary, 'utf8');
  await withWindowsReadLock(primary, async releaseSoon => {
    assert.throws(() => store.savePaper(edited), error => ['EPERM', 'EBUSY', 'EACCES'].includes(error.code));
    assert.equal(fs.readFileSync(primary, 'utf8'), before);
    await releaseSoon();
    store.savePaper(edited);
  });
  assert.deepEqual(createStore(root).paper(id).position, edited.position);
  assert.deepEqual(createStore(root).paper(id).notes, edited.notes);
  assert.equal(fs.readFileSync(primary + '.backup', 'utf8'), before);
});

test('equivalent autosaves preserve the previous distinct reading position and all file revisions', t => {
  const root = temporaryWorkspace(t, 'paperbridge-unchanged-reading-');
  const store = createStore(root);
  const id = '1'.repeat(64);
  const file = path.join(root, 'papers', id + '.json');
  const first = { id, name: 'Flight', blocks: [{ id: 1, text: 'Birds' }], position: { block: 1, page: 1 } };
  store.savePaper(first);
  store.markPaperOpened(id);
  store.savePaper({ ...first, position: { block: 1, page: 2 } });
  store.updateLibraryMetadata({ id, title: 'Field notes', tags: ['bird'] });
  const paths = [file, file + '.backup', path.join(root, 'last-workspace.json'), path.join(root, 'library-index.json')];
  const revisions = () => paths.map(name => {
    const { ino, mtimeNs } = fs.statSync(name, { bigint: true });
    return [ino, mtimeNs, fs.readFileSync(name, 'utf8')];
  });
  const before = revisions();
  const reopened = createStore(root);
  const loaded = reopened.paper(id);
  assert.equal(loaded.libraryTitle, 'Field notes');
  reopened.savePaper({ ...loaded, position: { page: 2, block: 1 } });
  assert.deepEqual(revisions(), before);
  assert.equal(JSON.parse(fs.readFileSync(file + '.backup')).position.page, 1);
});

test('interrupted save prefers the newer same-ID body, repairs a stale recent copy and preserves the older backup', t => {
  const root = temporaryWorkspace(t, 'paperbridge-current-recovery-');
  const store = createStore(root);
  const id = '2'.repeat(64);
  const file = path.join(root, 'papers', id + '.json');
  const recent = path.join(root, 'last-workspace.json');
  const first = { id, name: 'Evidence', position: { page: 1 }, blocks: [{ id: 1, text: 'Source', notes: [] }] };
  store.savePaper(first);
  store.markPaperOpened(id);
  store.updateLibraryMetadata({ id, title: 'Retained label', tags: ['test'] });
  // Simulate an abrupt exit after the paper rename, before the recent copy and index.
  const child = spawnSync(process.execPath, ['-e', `
    const [moduleName, root, id] = process.argv.slice(1);
    const store = require(moduleName).createStore(root);
    const changed = store.paper(id);
    changed.position.page = 2;
    Object.assign(changed.blocks[0], { status: 'ok', translation: '原文', notes: ['Newest'] });
    store.savePaper(changed, () => process.exit(75));
  `, require.resolve('../electron/storage.cjs'), root, id], { windowsHide: true, encoding: 'utf8' });
  assert.equal(child.status, 75, child.stderr);
  assert.equal(JSON.parse(fs.readFileSync(recent)).position.page, 1);
  const reopened = createStore(root);
  const latest = reopened.paper(reopened.lastPaperId());
  assert.equal(latest.position.page, 2);
  assert.equal(latest.libraryTitle, 'Retained label');
  assert.equal(reopened.list()[0].translatedCount, 1);
  reopened.savePaper(latest);
  const backup = fs.readFileSync(file + '.backup');
  assert.equal(JSON.parse(backup).position.page, 1);
  fs.writeFileSync(file, backup);
  assert.deepEqual(createStore(root).paper(id), latest, 'A valid older primary cannot replace a newer indexed snapshot');
  fs.writeFileSync(file, '{damaged');
  const recovered = createStore(root);
  assert.equal(recovered.lastPaperId(), id);
  assert.deepEqual(recovered.paper(id), latest);
  recovered.savePaper(latest);
  assert.deepEqual(fs.readFileSync(file + '.backup'), backup);
  fs.writeFileSync(file, '{damaged');
  fs.writeFileSync(recent, JSON.stringify({ ...latest, id: '3'.repeat(64) }));
  assert.equal(createStore(root).paper(id).position.page, 1, 'An unrelated recent paper is never used for recovery');
  fs.writeFileSync(recent, '{damaged');
  assert.equal(createStore(root).paper(id).position.page, 1);
  fs.writeFileSync(recent, JSON.stringify(latest));
  fs.unlinkSync(file);
  fs.unlinkSync(file + '.backup');
  assert.deepEqual(createStore(root).paper(id), latest);
  assert.ok(createStore(root).list()[0].workspaceAvailable);
  store.clearData();
  assert.equal(fs.existsSync(recent), false);
  assert.deepEqual(createStore(root).list(), []);
});

test('malformed document annotations cannot replace a readable backup or crash the Inspector', t => {
  const root = temporaryWorkspace(t, 'paperbridge-annotation-recovery-');
  const id = '4'.repeat(64), file = path.join(root, 'papers', id + '.json');
  const store = createStore(root);
  const legacy = { id, blocks: [{ id: 1, text: 'Source', notes: ['Legacy note'] }],
    viewNotes: [{ text: 'Source', body: 'Keep this note' }], pdfHighlights: [{ page: 2, text: 'Evidence' }] };
  store.savePaper(legacy);
  const backup = fs.readFileSync(file);
  fs.copyFileSync(file, file + '.backup');
  for (const key of ['viewNotes', 'viewHighlights', 'pdfNotes', 'pdfHighlights']) {
    for (const broken of [{}, [null], [[]]]) {
      const damaged = { ...legacy, [key]: broken };
      assert.throws(() => store.savePaper(damaged), /Invalid paper workspace/);
      fs.writeFileSync(file, JSON.stringify(damaged));
      const reopened = createStore(root);
      const recovered = reopened.paper(id);
      assert.deepEqual(recovered.viewNotes, legacy.viewNotes);
      assert.deepEqual(recovered.pdfHighlights, legacy.pdfHighlights);
      assert.deepEqual(recovered.blocks, legacy.blocks);
      assert.deepEqual(recovered[key], legacy[key]);
      reopened.savePaper(recovered);
      assert.deepEqual(fs.readFileSync(file + '.backup'), backup);
    }
  }
});

test('a missing or damaged index cannot hide a newer recent copy of the same paper', t => {
  const root = temporaryWorkspace(t, 'paperbridge-recent-without-index-');
  const id = '5'.repeat(64), index = path.join(root, 'library-index.json');
  const recent = path.join(root, 'last-workspace.json');
  const store = createStore(root);
  store.savePaper({ id, name: 'Evidence', blocks: [{ id: 1, text: 'Source' }], position: { page: 1 } });
  store.markPaperOpened(id);
  store.updateLibraryMetadata({ id, title: 'Label from backup', tags: ['keep'] });
  const oldIndex = fs.readFileSync(index);
  const first = JSON.parse(fs.readFileSync(recent));
  const latest = { ...first, position: { page: 2 }, updatedAt: new Date(Date.parse(first.updatedAt) + 1000).toISOString(),
    blocks: [{ ...first.blocks[0], translation: '原文', status: 'ok', notes: ['Newest'] }] };
  for (const withBackup of [true, false]) {
    if (withBackup) {
      fs.writeFileSync(index, '{interrupted');
      fs.writeFileSync(index + '.backup', oldIndex);
    } else {
      fs.rmSync(index, { force: true });
      fs.rmSync(index + '.backup', { force: true });
    }
    fs.writeFileSync(recent, JSON.stringify(latest));
    const reopened = createStore(root);
    assert.deepEqual(reopened.paper(id).position, latest.position);
    const snapshot = bootstrapSnapshot(reopened, 'test');
    assert.equal(snapshot.lastPaperId, id);
    assert.equal(snapshot.library[0].translatedCount, 1);
    if (withBackup) assert.equal(snapshot.library[0].name, 'Label from backup');
    assert.deepEqual(reopened.paper(id).blocks, latest.blocks);
    for (const other of [{ id: '6'.repeat(64) }, { updatedAt: first.updatedAt },
      { updatedAt: '2000-01-01T00:00:00.000Z' }, { viewHighlights: [null] }]) {
      fs.writeFileSync(recent, JSON.stringify({ ...latest, ...other }));
      assert.deepEqual(reopened.paper(id).position, first.position);
    }
  }
});

test('a Windows lock on the backup prevents overwriting a good primary until retry',
  { skip: process.platform !== 'win32', timeout: 20000 }, async t => {
    const root = temporaryWorkspace(t, 'paperbridge-locked-backup-');
    const store = createStore(root);
    const id = '3'.repeat(64);
    const file = path.join(root, 'papers', id + '.json');
    const snapshot = page => ({ id, name: 'Spectra', blocks: [], position: { page } });
    store.savePaper(snapshot(1));
    store.savePaper(snapshot(2));
    await withWindowsReadLock(file + '.backup', async releaseSoon => {
      assert.throws(() => store.savePaper(snapshot(3)), error => ['EPERM', 'EBUSY', 'EACCES'].includes(error.code));
      assert.equal(createStore(root).paper(id).position.page, 2);
      assert.equal(JSON.parse(fs.readFileSync(file + '.backup')).position.page, 1);
      assert.ok(fs.readdirSync(path.dirname(file)).every(name => !name.endsWith('.tmp')));
      await releaseSoon();
      store.savePaper(snapshot(3));
    });
    assert.equal(createStore(root).paper(id).position.page, 3);
    assert.equal(JSON.parse(fs.readFileSync(file + '.backup')).position.page, 2);
  });

test('workspace saves papers and can recover a damaged primary file', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'paperbridge-test-'));
  try {
    const store = createStore(root);
    const id = 'a'.repeat(64);
    store.savePaper({ id, name: 'First', blocks: [], createdAt: '2026-01-01' });
    store.savePaper({ id, name: 'Second', blocks: [], createdAt: '2026-01-01' });
    assert.equal(store.list().length, 1);
    assert.equal(store.paper(id).name, 'Second');
    fs.writeFileSync(path.join(root, 'papers', `${id}.json`), '{broken');
    assert.equal(store.paper(id).name, 'First');
    assert.throws(() => safeId('../outside'));
  } finally {
    if (!path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep)) throw new Error('Unexpected temporary path');
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('GPU vendor classification distinguishes AMD from CUDA-capable vendors', () => {
  assert.equal(vendorOf('NVIDIA GeForce RTX 4070'), 'NVIDIA');
  assert.equal(vendorOf('AMD Radeon RX 7800 XT'), 'AMD');
  assert.equal(vendorOf('Intel Arc'), 'Intel');
});

test('clearing saved work keeps original PDF copies', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'paperbridge-clear-'));
  try {
    const store = createStore(root);
    const id = 'b'.repeat(64);
    store.savePaper({ id, name: 'Saved work', blocks: [] });
    store.saveSettings({ translationModel: 'example' });
    store.saveUpdateCheckAt(1_700_000_000_000);
    assert.equal(store.lastUpdateCheckAt(), 1_700_000_000_000);
    store.saveGlossary([{ source: 'term', target: 'term' }]);
    fs.mkdirSync(path.join(root, 'pdfs'), { recursive: true });
    fs.writeFileSync(store.pdfPath(id), '%PDF-1.4\n');
    const interrupted = [
      'settings.json.123.tmp', 'glossary.json.backup.456.tmp', 'updates.json.123.tmp',
      'last-paper.json.backup.123.tmp', 'library-index.json.backup.123.tmp',
      path.join('papers', id + '.json.123.tmp'), path.join('papers', id + '.json.backup.456.tmp')
    ];
    const unrelated = ['settings.json.archive.123.tmp', 'private.json.123.tmp', path.join('papers', 'notes.123.tmp')];
    const extracted = [path.join('mineru-results', 'f'.repeat(16), 'images', 'figure.png'),
      path.join('mineru', id, 'auto', 'original.md')];
    const retained = [path.join('mineru', 'manual', 'document.md'), path.join('tools', 'mineru', 'runtime.txt')];
    for (const name of [...extracted, ...retained]) {
      fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
      fs.writeFileSync(path.join(root, name), 'saved content');
    }
    const outside = path.dirname(path.join(root, retained[1]));
    fs.symlinkSync(outside, path.join(root, 'mineru-results', 'e'.repeat(16)), 'junction');
    fs.symlinkSync(outside, path.join(root, 'mineru-results', 'f'.repeat(16), 'linked-runtime'), 'junction');
    for (const name of [...interrupted, ...unrelated]) fs.writeFileSync(path.join(root, name), 'test data');
    store.clearData();
    for (const name of retained) assert.equal(fs.readFileSync(path.join(root, name), 'utf8'), 'saved content');
    for (const name of [...extracted, ...interrupted]) assert.equal(fs.existsSync(path.join(root, name)), false, name);
    for (const name of unrelated) assert.equal(fs.readFileSync(path.join(root, name), 'utf8'), 'test data', name);
    assert.equal(store.paper(id), null);
    assert.deepEqual(store.glossary(), []);
    assert.equal(store.settings().translationModel, 'translategemma:4b');
    assert.equal(store.settings().autoCheckUpdates, true);
    assert.equal(store.lastUpdateCheckAt(), 0);
    assert.equal(fs.existsSync(store.pdfPath(id)), true);
  } finally {
    if (!path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep)) throw new Error('Unexpected temporary path');
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('clearing archived PDFs removes only managed copies and interrupted imports when explicitly requested', t => {
  const base = temporaryWorkspace(t, 'paperbridge-archived-copies-');
  const store = createStore(path.join(base, 'workspace'));
  const id = 'c'.repeat(64);
  const archived = store.pdfPath(id);
  const directory = path.dirname(archived);
  fs.mkdirSync(directory, { recursive: true });
  const source = path.join(base, 'Original research.pdf');
  fs.writeFileSync(source, '%PDF-1.4\nSource bytes');
  fs.copyFileSync(source, archived);
  const interrupted = archived + '.123.3c7532e2-e7d5-4d67-a2d1-4e75554a1088.tmp';
  const unrelated = path.join(directory, 'My PDF.pdf');
  const backup = archived + '.personal-backup';
  const nested = path.join(directory, 'shared');
  fs.mkdirSync(nested);
  for (const file of [interrupted, unrelated, backup, path.join(nested, id + '.pdf')]) fs.writeFileSync(file, 'retained');
  assert.equal(store.clearData('true').archivedPdfsRemoved, 0);
  assert.ok(fs.existsSync(archived));
  assert.deepEqual(store.clearData(true), { archivedPdfsRemoved: 1 });
  assert.ok(!fs.existsSync(archived) && !fs.existsSync(interrupted));
  assert.equal(fs.readFileSync(source, 'utf8'), '%PDF-1.4\nSource bytes');
  for (const file of [unrelated, backup, path.join(nested, id + '.pdf')]) assert.equal(fs.readFileSync(file, 'utf8'), 'retained');
  assert.deepEqual(store.clearData(true), { archivedPdfsRemoved: 0 });
});

test('a locked archived PDF leaves the reset workspace usable and can be removed on retry', { skip: process.platform !== 'win32', timeout: 20000 }, async t => {
  const root = temporaryWorkspace(t, 'paperbridge-clear-locked-pdf-');
  const store = createStore(root), id = 'd'.repeat(64), archived = store.pdfPath(id);
  store.savePaper({ id, name: 'Notebook', blocks: [] });
  fs.mkdirSync(path.dirname(archived), { recursive: true });
  fs.writeFileSync(archived, '%PDF-1.4');
  await withWindowsReadLock(archived, () => {
    const result = store.clearData(true);
    assert.equal(result.archivedPdfsRemoved, 0);
    assert.ok(result.pdfCleanupError);
    assert.deepEqual(createStore(root).list(), []);
    assert.equal(fs.readFileSync(archived, 'utf8'), '%PDF-1.4');
  });
  assert.deepEqual(store.clearData(true), { archivedPdfsRemoved: 1 });
  assert.equal(fs.existsSync(archived), false);
});

test('a cleanup retry preserves a changed archive and a later default reset cancels pending removals', { skip: process.platform !== 'win32', timeout: 20000 }, async t => {
  const root = temporaryWorkspace(t, 'paperbridge-archive-choice-');
  const store = createStore(root);
  const archived = store.pdfPath('c'.repeat(64));
  fs.mkdirSync(path.dirname(archived), { recursive: true });
  fs.writeFileSync(archived, '%PDF-1.4 first copy');
  await withWindowsReadLock(archived, async () => assert.equal(store.clearData(true).pendingArchivedPdfs, 1));
  fs.writeFileSync(archived, '%PDF-1.5 updated between attempts');
  assert.deepEqual(createStore(root).retryArchiveCleanup(), { archivedPdfsRemoved: 0, archivedPdfsKept: 1 });
  assert.equal(fs.readFileSync(archived, 'utf8'), '%PDF-1.5 updated between attempts');

  await withWindowsReadLock(archived, async () => assert.equal(store.clearData(true).pendingArchivedPdfs, 1));
  const unrelated = store.pdfPath('e'.repeat(64));
  fs.writeFileSync(unrelated, '%PDF-1.4 another copy');
  assert.deepEqual(store.clearData(), { archivedPdfsRemoved: 0 });
  const restarted = createStore(root);
  assert.equal(restarted.pendingArchivedPdfs(), 0);
  assert.deepEqual(restarted.retryArchiveCleanup(), { archivedPdfsRemoved: 0 });
  assert.ok(fs.existsSync(archived) && fs.existsSync(unrelated));
});

test('library orders opens independently of edits and retains paper metadata across restart', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'paperbridge-last-opened-'));
  try {
    const store = createStore(root);
    const olderId = 'c'.repeat(64);
    const newerId = 'd'.repeat(64);
    store.savePaper({ id: olderId, name: 'Original title', libraryTitle: 'Opened without editing', blocks: [{ status: 'ok' }, { status: 'pending' }] });
    await new Promise(resolve => setTimeout(resolve, 10));
    store.savePaper({ id: newerId, name: 'Edited later', blocks: [] });
    store.markPaperOpened(newerId);
    const opened = store.markPaperOpened(olderId);
    store.savePaper({ ...store.paper(newerId), name: 'Edited after both opens' });
    const restarted = bootstrapSnapshot(createStore(root), '0.2.0');
    assert.deepEqual(restarted.library.map(item => item.id), [olderId, newerId]);
    assert.equal(restarted.library[0].name, 'Opened without editing');
    assert.equal(restarted.library[0].lastOpened, opened.lastOpened);
    assert.equal(restarted.library[0].translatedCount, 1);
    assert.equal(store.paper(olderId).name, 'Original title');
    assert.equal(restarted.lastPaperId, olderId);
    assert.equal(restarted.version, '0.2.0');
    assert.throws(() => store.markPaperOpened('e'.repeat(64)), /could not be loaded/);
    assert.throws(() => store.markPaperOpened('../outside'), /Invalid paper ID/);
    store.clearData();
    assert.equal(bootstrapSnapshot(createStore(root), '0.2.0').lastPaperId, null);
  } finally {
    if (!path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep)) throw new Error('Unexpected temporary path');
    fs.rmSync(root, { recursive: true, force: true });
  }
});
