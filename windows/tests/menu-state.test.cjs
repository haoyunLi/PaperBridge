const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeMenuState, menuCommandState, applyMenuState } = require('../electron/menu-state.cjs');

const readyPaper = { ready: true, hasPaper: true, busy: false, hasSelection: true, canUndo: true, canUndoAnnotation: true, canUndoParagraph: true, canPrimaryTask: true,
  canGoBack: true, canGoForward: true, canSummarize: true, canFullTranslation: true, canLookupSelection: true, canExport: true, checkingUpdates: false, canUseReadingLayout: true };

test('startup and empty-workspace menus cannot dispatch paper or selection actions', () => {
  assert.equal(Object.values(menuCommandState({})).every(enabled => !enabled), true);
  const empty = menuCommandState({ ...readyPaper, hasPaper: false });
  for (const command of ['export', 'summary', 'find', 'readingBack', 'readingForward', 'primaryTask', 'generateSummary', 'generateFullTranslation', 'undo', 'translateSelection', 'explainSelection', 'highlightSelection', 'focusReading', 'toggleSidebar']) {
    assert.equal(empty[command], false, `${command} needs a paper`);
  }
  for (const command of ['openPdf', 'library', 'glossary', 'settings', 'setup', 'onboarding', 'checkUpdates']) assert.equal(empty[command], true);
});

test('native undo commands distinguish notes, paragraph edits and other workspace changes', () => {
  const onlyBookmark = menuCommandState({ ...readyPaper, canUndoAnnotation: false, canUndoParagraph: false });
  assert.deepEqual([onlyBookmark.undo, onlyBookmark.undoAnnotation, onlyBookmark.undoParagraph], [true, false, false]);
  const busy = menuCommandState({ ...readyPaper, busy: true });
  assert.equal(busy.undoAnnotation, true);
  assert.equal(busy.undoParagraph, false);
});

test('busy work disables import/export and generation while keeping navigation and annotations available', () => {
  const busy = menuCommandState({ ...readyPaper, busy: true, canLookupSelection: false });
  for (const command of ['openPdf', 'export', 'primaryTask', 'generateSummary', 'generateFullTranslation', 'translateSelection', 'explainSelection']) assert.equal(busy[command], false);
  for (const command of ['summary', 'find', 'highlightSelection', 'undo', 'inspector', 'library', 'focusReading', 'toggleSidebar']) assert.equal(busy[command], true);
});

test('selection, task availability and update progress each control the corresponding commands', () => {
  const all = menuCommandState(readyPaper);
  assert.equal(Object.values(all).every(Boolean), true);
  const unavailable = menuCommandState({ ...readyPaper, hasSelection: false, canUndo: false, canPrimaryTask: false,
    canGoBack: false, canGoForward: false, canSummarize: false, canFullTranslation: false, canExport: false, checkingUpdates: true });
  for (const command of ['translateSelection', 'explainSelection', 'highlightSelection', 'undo', 'readingBack', 'readingForward', 'primaryTask', 'generateSummary', 'generateFullTranslation', 'export', 'checkUpdates']) assert.equal(unavailable[command], false);
  assert.equal(unavailable.onboarding, true);
  const layoutBlocked = menuCommandState({ ...readyPaper, canUseReadingLayout: false });
  assert.equal(layoutBlocked.focusReading, false);
  assert.equal(layoutBlocked.toggleSidebar, false);
});

test('menu IPC data accepts boolean capabilities only and missing fields clear earlier enablement', () => {
  for (const invalid of [null, [], 'ready', { ready: 1 }, { hasPaper: 'false' }, { execute: true }, JSON.parse('{"__proto__":true}')]) {
    assert.throws(() => normalizeMenuState(invalid), /Invalid menu state/);
  }
  const inherited = Object.create({ hasPaper: true }); inherited.ready = true;
  assert.equal(normalizeMenuState(inherited).hasPaper, false);
  assert.equal(normalizeMenuState({ ready: true }).hasSelection, false);
});

test('applying a new snapshot updates existing native menu items without modifying unrelated entries', () => {
  const items = new Map(Object.keys(menuCommandState({})).map(command => [`command:${command}`, { enabled: false }]));
  items.set('quit', { enabled: true });
  const menu = { getMenuItemById: id => items.get(id) };
  applyMenuState(menu, readyPaper);
  assert.equal(items.get('command:export').enabled, true);
  applyMenuState(menu, { ready: true });
  assert.equal(items.get('command:export').enabled, false);
  assert.equal(items.get('command:onboarding').enabled, true);
  assert.equal(items.get('quit').enabled, true);
  assert.doesNotThrow(() => applyMenuState(null, {}));
});

test('Settings leaves only the manual update command available when no check is running', () => {
  const settings = { ...readyPaper, settingsOpen: true };
  const enabled = state => Object.entries(menuCommandState(state)).filter(([, value]) => value).map(([command]) => command);
  assert.deepEqual(enabled(settings), ['checkUpdates']);
  assert.deepEqual(enabled({ ...settings, checkingUpdates: true }), []);
});

test('Mac 1.11 paste, inspector toggle and selection note track the active paper and pending import', () => {
  const item = {};
  const menu = { getMenuItemById: id => id === 'command:inspector' ? item : null };
  const empty = applyMenuState(menu, { ready: true });
  assert.equal(empty.pasteText, true);
  assert.equal(empty.editSelectionNote, false);
  assert.deepEqual(item, { enabled: false, label: 'Show Research Inspector' });
  const shown = applyMenuState(menu, { ...readyPaper, inspectorVisible: true });
  assert.equal(shown.editSelectionNote, true);
  assert.deepEqual(item, { enabled: true, label: 'Hide Research Inspector' });
  const pending = applyMenuState(menu, { ...readyPaper, busy: true, importPending: true });
  for (const command of ['pasteText', 'summary', 'find', 'readingBack', 'readingForward', 'editSelectionNote', 'highlightSelection',
    'undo', 'undoAnnotation', 'undoParagraph', 'inspector', 'translateSelection', 'explainSelection']) {
    assert.equal(pending[command], false, command + ' cannot act on the previous paper during import');
  }
  assert.equal(pending.settings, true);
  assert.equal(pending.checkUpdates, true);
});
