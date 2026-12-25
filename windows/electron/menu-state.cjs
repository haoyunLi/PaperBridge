const MENU_STATE_KEYS = Object.freeze([
  'ready', 'hasPaper', 'busy', 'hasSelection', 'canUndo', 'canUndoAnnotation', 'canUndoParagraph', 'canGoBack', 'canGoForward', 'canPrimaryTask',
  'canSummarize', 'canFullTranslation', 'canLookupSelection', 'canExport', 'checkingUpdates', 'canUseReadingLayout', 'inspectorVisible', 'importPending', 'settingsOpen'
]);

function normalizeMenuState(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid menu state.');
  const allowed = new Set(MENU_STATE_KEYS);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key) || typeof value[key] !== 'boolean') throw new Error(`Invalid menu state field: ${key}`);
  }
  return Object.fromEntries(MENU_STATE_KEYS.map(key => [key, Object.hasOwn(value, key) && value[key] === true]));
}

function menuCommandState(value) {
  const state = normalizeMenuState(value);
  const workspace = state.ready && !state.settingsOpen;
  const paper = workspace && state.hasPaper && !state.importPending;
  const idlePaper = paper && !state.busy;
  return {
    openPdf: workspace && !state.busy,
    pasteText: workspace && !state.busy,
    export: idlePaper && state.canExport,
    library: workspace,
    glossary: workspace,
    summary: paper,
    find: paper,
    readingBack: paper && state.canGoBack,
    readingForward: paper && state.canGoForward,
    primaryTask: idlePaper && state.canPrimaryTask,
    generateSummary: idlePaper && state.canSummarize,
    generateFullTranslation: idlePaper && state.canFullTranslation,
    undo: paper && state.canUndo,
    undoAnnotation: paper && state.canUndoAnnotation,
    undoParagraph: idlePaper && state.canUndoParagraph,
    translateSelection: paper && state.hasSelection && state.canLookupSelection,
    explainSelection: paper && state.hasSelection && state.canLookupSelection,
    highlightSelection: paper && state.hasSelection && !state.importPending,
    editSelectionNote: paper && state.hasSelection && !state.importPending,
    focusReading: paper && state.canUseReadingLayout,
    toggleSidebar: paper && state.canUseReadingLayout,
    inspector: paper && !state.importPending,
    settings: workspace,
    setup: workspace,
    onboarding: workspace,
    checkUpdates: state.ready && !state.checkingUpdates
  };
}

function applyMenuState(menu, value) {
  const commands = menuCommandState(value);
  for (const [command, enabled] of Object.entries(commands)) {
    const item = menu?.getMenuItemById(`command:${command}`);
    if (item) item.enabled = enabled;
    if (item && command === 'inspector') item.label = value.inspectorVisible ? 'Hide Research Inspector' : 'Show Research Inspector';
  }
  return commands;
}

module.exports = { MENU_STATE_KEYS, normalizeMenuState, menuCommandState, applyMenuState };
