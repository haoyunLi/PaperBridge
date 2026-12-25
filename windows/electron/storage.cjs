const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { trimLibraryText } = require('./library-metadata.mjs');
const { savedStyleGuide } = require('./translation-style.mjs');
const { safeStoredSettings, safeStoredPaper } = require('./workspace-privacy.mjs');
const readingAppearanceDefaults = require('./reading-appearance.json');
const { normalizeReadingAppearance } = require('./reading-appearance.mjs');
const { clearWorkspaceFiles, recoverWorkspaceFiles } = require('./workspace-clear.cjs');
const { ArchiveCleanup } = require('./archive-cleanup.cjs');
const { translationProgress, referenceCoverageVersion } = require('../src/references.mjs');

const defaults = {
  aiProvider: 'ollama',
  openAITranslationModel: '',
  openAISummaryModel: '',
  openAIExplainModel: '',
  openAIQuickLookupModel: '',
  translationStyleGuide: '',
  ollamaBaseURL: 'http://localhost:11434',
  translationModel: 'translategemma:4b',
  summaryModel: 'translategemma:4b',
  explainModel: 'translategemma:4b',
  sourceLanguage: 'English',
  targetLanguage: 'Simplified Chinese',
  maxParagraphChars: 1800,
  ...readingAppearanceDefaults,
  mineruExecutable: '',
  mineruBackend: 'auto',
  pdfExtractionMode: 'mineruPreferred',
  quickLookupModel: 'translategemma:4b',
  autoCheckUpdates: true,
  autoDownloadUpdates: false,
  onboardingCompletedVersion: 0,
  onboardingPage: 0,
  setupComponents: { ollama: true, models: true, mineru: true }
};

function safeId(id) {
  if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) throw new Error('Invalid paper ID');
  return id;
}

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function validSetting(key, value) {
  if (key === 'lineHeight' || key === 'lineSpacing') return value === null || Number.isFinite(value);
  if (key === 'setupComponents') return isRecord(value) &&
    Object.keys(defaults.setupComponents).every(name => !Object.hasOwn(value, name) || typeof value[name] === 'boolean');
  return !Object.hasOwn(defaults, key) || typeof value === typeof defaults[key];
}

function validSettings(value) {
  return isRecord(value) && Object.entries(value).every(([key, item]) => validSetting(key, item));
}

// Legacy terminology can predate language pairs and recent markers can predate openedAt.
const validTerm = term => typeof term?.source === 'string' && typeof term?.target === 'string' &&
  ['sourceLanguage', 'targetLanguage'].every(key => !Object.hasOwn(term, key) || typeof term[key] === 'string');
const validGlossary = value => Array.isArray(value) && value.length <= 500 && value.every(validTerm);
const validRecent = value => isRecord(value) && typeof value.id === 'string' && /^[a-f0-9]{64}$/.test(value.id) &&
  (!Object.hasOwn(value, 'openedAt') || isRecord(value.openedAt) &&
    Object.values(value.openedAt).every(date => typeof date === 'string' && Number.isFinite(Date.parse(date))));

function readJson(file, fallback, valid, salvage) {
  let partial;
  for (const candidate of [file, `${file}.backup`]) {
    try {
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (!valid || valid(parsed)) return parsed;
      // Prefer a complete backup before salvaging individual settings or terms.
      if (salvage && partial === undefined) partial = salvage(parsed);
    } catch { /* try backup */ }
  }
  return partial ?? fallback;
}

function fileRevision(fd) {
  try {
    const stat = fs.fstatSync(fd, { bigint: true });
    if (!stat.isFile() || !stat.ino) return null;
    return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');
  } catch { return null; }
}

const renameRetryClock = new Int32Array(new SharedArrayBuffer(4));
function replaceJsonFile(staged, target) {
  // Windows readers can briefly deny FILE_SHARE_DELETE. Retry the same atomic
  // rename so the previous complete file stays readable throughout the save.
  const delays = [10, 20, 40, 80, 120];
  for (let attempt = 0; ; attempt++) {
    try { fs.renameSync(staged, target); return; }
    catch (error) {
      if (process.platform !== 'win32' || attempt === delays.length ||
          !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      Atomics.wait(renameRetryClock, 0, 0, delays[attempt]);
    }
  }
}

function readPrimaryForSave(file, valid) {
  let fd;
  try { fd = fs.openSync(file, 'r'); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  try {
    const text = fs.readFileSync(fd, 'utf8');
    let value;
    try { value = JSON.parse(text); } catch { return null; }
    return !valid || valid(value) ? { text, value, revision: fileRevision(fd) } : null;
  } finally { fs.closeSync(fd); }
}

function replaceText(file, text, captureRevision = false) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(temporary, 'w');
  let committed = false;
  try {
    fs.writeFileSync(fd, text, 'utf8');
    replaceJsonFile(temporary, file);
    committed = true;
    // Stat our own handle so a concurrent replacement cannot stamp a different paper.
    return captureRevision ? fileRevision(fd) : null;
  } finally {
    fs.closeSync(fd);
    if (!committed) try { fs.unlinkSync(temporary); } catch { /* retain the original save error */ }
  }
}

function previousText(previous, sanitize) {
  const safe = sanitize ? sanitize(previous.value) : previous.value;
  return safe === previous.value ? previous.text : JSON.stringify(safe, null, 2);
}

function writeJson(file, value, { validBackup, sanitizeBackup } = {}) {
  const text = JSON.stringify(value, null, 2);
  const previous = readPrimaryForSave(file, validBackup);
  if (previous?.text === text) return;
  // Only malformed data may be skipped. A failed backup write must leave a good primary intact.
  if (previous) replaceText(`${file}.backup`, previousText(previous, sanitizeBackup));
  replaceText(file, text);
}

function savePaperBody(file, paper) {
  const previous = readPrimaryForSave(file, value => validPaper(value, paper.id));
  // Library title and tags are durable in the independent index. Overlaying those fields
  // on open and setting updatedAt on save must not consume the previous distinct version.
  const content = ({ updatedAt, libraryTitle, tags, ...body }) => body;
  const saved = { ...paper, updatedAt: new Date().toISOString() };
  const text = JSON.stringify(saved, null, 2);
  if (previous && isDeepStrictEqual(content(previous.value), content(JSON.parse(text)))) return previous;
  if (previous) replaceText(`${file}.backup`, previousText(previous, safeStoredPaper));
  const revision = replaceText(file, text, true);
  return { value: saved, text, revision, changed: true };
}

const LIBRARY_INDEX_VERSION = 1;

function validBlock(block) {
  // Missing fields are common in older saves. Wrong types break Reader before a user can retry.
  return isRecord(block) && (block.text == null || typeof block.text === 'string') &&
    (block.translation == null || typeof block.translation === 'string') &&
    ['notes', 'highlights', 'translationHighlights'].every(key =>
      block[key] == null || (Array.isArray(block[key]) && block[key].every(item => item != null)));
}

function validPaper(value, id) {
  return isRecord(value) && value.id === id && (value.name == null || typeof value.name === 'string') &&
    Array.isArray(value.blocks) && value.blocks.every(validBlock) &&
    ['viewNotes', 'viewHighlights', 'pdfNotes', 'pdfHighlights'].every(key =>
      value[key] == null || (Array.isArray(value[key]) && value[key].every(isRecord))) ? value : null;
}

function readPaperRecord(file, id, { entry, recentFile, indexed = false }) {
  for (const candidate of [file, recentFile, `${file}.backup`]) {
    if (!candidate) continue;
    let fd;
    try {
      fd = fs.openSync(candidate, 'r');
      // Only the primary file can use the library's cached file revision.
      const revision = candidate === file ? fileRevision(fd) : null;
      const unchanged = revision && revision === entry?.paperRevision;
      if (indexed && unchanged) return { revision, safeToCopy: entry.safeToCopy === true };
      const paper = validPaper(JSON.parse(fs.readFileSync(fd, 'utf8')), id);
      // A restored primary can predate the independent copy, even if the index
      // was lost in the same incident. Only a strictly newer same-ID save wins.
      if (paper && candidate === file && recentFile && (!unchanged || Date.parse(entry?.updatedAt) > Date.parse(paper.updatedAt))) {
        try {
          const recent = validPaper(JSON.parse(fs.readFileSync(recentFile, 'utf8')), id);
          if (Date.parse(recent?.updatedAt) > Date.parse(paper.updatedAt)) return { paper: recent, revision: null };
        } catch { /* keep the valid primary */ }
      }
      if (paper) return { paper, revision };
    } catch { /* try backup */ }
    finally { if (fd !== undefined) fs.closeSync(fd); }
  }
  return null;
}

function normalizeLibraryTags(tags) {
  if (!Array.isArray(tags)) return [];
  return [...new Set(tags.filter(value => typeof value === 'string').map(trimLibraryText).filter(Boolean))].slice(0, 20);
}

function normalizeLibraryIndex(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== LIBRARY_INDEX_VERSION ||
      !value.entries || typeof value.entries !== 'object' || Array.isArray(value.entries)) return null;
  const entries = {};
  for (const [id, entry] of Object.entries(value.entries)) {
    if (!/^[a-f0-9]{64}$/.test(id) || !entry || typeof entry !== 'object' || Array.isArray(entry) || entry.id !== id ||
        typeof entry.documentName !== 'string' || typeof entry.libraryTitle !== 'string' || !Array.isArray(entry.tags) ||
        !entry.tags.every(tag => typeof tag === 'string') || typeof entry.createdAt !== 'string' ||
        typeof entry.updatedAt !== 'string' || typeof entry.type !== 'string' || !Number.isInteger(entry.blockCount) ||
        !Number.isInteger(entry.translatedCount)) return null;
    entries[id] = { ...entry, tags: normalizeLibraryTags(entry.tags) };
  }
  return { version: LIBRARY_INDEX_VERSION, entries };
}

function readLibraryIndex(file, recentId) {
  for (const candidate of [file, `${file}.backup`]) {
    try {
      const value = normalizeLibraryIndex(JSON.parse(fs.readFileSync(candidate, 'utf8')));
      if (!value) continue;
      // Keep the backup's labels, but recheck the active paper against the
      // independent recent copy before trusting an older cached revision.
      if (candidate !== file && value.entries[recentId]) delete value.entries[recentId].paperRevision;
      return value;
    } catch { /* try backup */ }
  }
  return { version: LIBRARY_INDEX_VERSION, entries: {} };
}

function libraryEntryFromPaper(paper, existing, revision) {
  const blocks = Array.isArray(paper.blocks) ? paper.blocks : [];
  const { translatableCount, translatedCount } = translationProgress(blocks);
  const documentName = typeof paper.name === 'string' && paper.name ? paper.name : existing?.documentName || 'Untitled paper';
  return {
    id: paper.id,
    paperRevision: revision,
    safeToCopy: safeStoredPaper(paper) === paper,
    documentName,
    libraryTitle: existing ? existing.libraryTitle : typeof paper.libraryTitle === 'string' ? trimLibraryText(paper.libraryTitle) : '',
    tags: existing ? existing.tags : normalizeLibraryTags(paper.tags),
    createdAt: typeof paper.createdAt === 'string' ? paper.createdAt : existing?.createdAt || '',
    updatedAt: typeof paper.updatedAt === 'string' ? paper.updatedAt : existing?.updatedAt || '',
    type: typeof paper.type === 'string' ? paper.type : existing?.type || '',
    blockCount: blocks.length,
    referenceCoverageVersion, translatableCount, translatedCount
  };
}

function createStore(root) {
  let recovery = recoverWorkspaceFiles(root);
  const papersDir = path.join(root, 'papers');
  const pdfDir = path.join(root, 'pdfs');
  const archiveCleanup = new ArchiveCleanup(root, pdfDir, papersDir);
  const lastPaperFile = path.join(root, 'last-paper.json');
  const recentBody = path.join(root, 'last-workspace.json');
  const readRecent = () => readJson(lastPaperFile, {}, validRecent,
    value => validRecent({ id: value?.id }) ? { id: value.id } : undefined);
  const libraryIndexFile = path.join(root, 'library-index.json');
  let libraryPersistenceWarning = '';
  const paperPath = id => path.join(papersDir, `${safeId(id)}.json`);
  const pdfPath = id => path.join(pdfDir, `${safeId(id)}.pdf`);
  // Migrate on first access, not during a library scan. Rewrite each version
  // atomically in place, without rotating a private URL into another backup
  // or changing the user's recorded reading and editing times.
  const checked = new Set();
  function migratePrivateFields(file, sanitize, writing) {
    if (checked.has(file)) return;
    try {
      const previous = readPrimaryForSave(file);
      if (previous) {
        const clean = sanitize(previous.value);
        if (clean !== previous.value) replaceText(file, JSON.stringify(clean, null, 2));
      }
      checked.add(file);
    } catch (error) {
      // A read-only workspace is still usable with a sanitized in-memory copy.
      if (writing) throw error;
    }
  }
  function migrateSettings(writing) {
    const file = path.join(root, 'settings.json');
    migratePrivateFields(file, safeStoredSettings, writing);
    migratePrivateFields(file + '.backup', safeStoredSettings, writing);
  }
  function migratePaper(id, writing) {
    const file = paperPath(id);
    migratePrivateFields(file, safeStoredPaper, writing);
    migratePrivateFields(file + '.backup', safeStoredPaper, writing);
    if (!checked.has(recentBody) && readRecent().id === id) migratePrivateFields(recentBody, safeStoredPaper, writing);
  }
  const writeIndex = index => writeJson(libraryIndexFile, index, { validBackup: normalizeLibraryIndex });
  const reconcileLibraryIndex = ({ tolerateWriteFailure = false, recent = readRecent() } = {}) => {
    const index = readLibraryIndex(libraryIndexFile, recent.id);
    const available = new Set();
    const files = fs.existsSync(papersDir) ? fs.readdirSync(papersDir) : [];
    const ids = new Set(files.map(name => name.match(/^([a-f0-9]{64})\.json(?:\.backup)?$/)?.[1]).filter(Boolean));
    if (recent.id && fs.existsSync(recentBody)) ids.add(recent.id);
    let changed = false;
    for (const id of ids) {
      const entry = index.entries[id];
      // Rebuild old progress once, even when the underlying paper is unchanged.
      const currentProgress = entry?.referenceCoverageVersion === referenceCoverageVersion &&
        Number.isInteger(entry.translatableCount) && entry.translatableCount >= entry.translatedCount &&
        entry.translatableCount <= entry.blockCount;
      const record = readPaperRecord(paperPath(id), id, { entry, indexed: currentProgress, recentFile: recent.id === id && recentBody });
      if (!record) continue;
      available.add(id);
      if (!record.paper) continue;
      const next = libraryEntryFromPaper(record.paper, entry, record.revision);
      if (JSON.stringify(index.entries[id]) !== JSON.stringify(next)) { index.entries[id] = next; changed = true; }
    }
    if (changed) {
      try { writeIndex(index); }
      catch (error) {
        if (!tolerateWriteFailure) throw error;
        libraryPersistenceWarning = 'Library labels and metadata were not persisted. Fix the storage issue, then retry.';
      }
    }
    return { index, available };
  };
  const librarySnapshot = () => {
    libraryPersistenceWarning = '';
    const recent = readRecent();
    const { index, available } = reconcileLibraryIndex({ tolerateWriteFailure: true, recent });
    const library = Object.values(index.entries).map(entry => {
      const opened = recent?.openedAt?.[entry.id];
      return { id: entry.id, name: entry.libraryTitle || entry.documentName, tags: [...entry.tags], createdAt: entry.createdAt,
        updatedAt: entry.updatedAt, type: entry.type, lastOpened: typeof opened === 'string' ? opened : null,
        blockCount: entry.blockCount, translatableCount: entry.translatableCount,
        translatedCount: entry.translatedCount, workspaceAvailable: available.has(entry.id) };
    }).sort((a, b) => Number(b.id === recent?.id) - Number(a.id === recent?.id)
      || (b.lastOpened || b.createdAt || b.updatedAt || '').localeCompare(a.lastOpened || a.createdAt || a.updatedAt || ''));
    return { library, lastPaperId: available.has(recent?.id) ? recent.id : null };
  };
  const availableRecord = (id, recent) => readPaperRecord(paperPath(id), id, {
    entry: readLibraryIndex(libraryIndexFile, recent.id).entries[id], indexed: true, recentFile: recent.id === id && recentBody
  });
  return {
    root,
    pdfPath,
    settings() {
      migrateSettings(false);
      const saved = readJson(path.join(root, 'settings.json'), {}, validSettings, value => isRecord(value)
        ? Object.fromEntries(Object.entries(value).filter(([key, item]) => validSetting(key, item))) : undefined);
      const safe = safeStoredSettings(isRecord(saved) ? saved : {});
      return { ...defaults, ...safe, ...normalizeReadingAppearance(safe), aiProvider: safe.aiProvider === 'openai' ? 'openai' : 'ollama', translationStyleGuide: savedStyleGuide(safe.translationStyleGuide) };
    },
    saveSettings(settings) {
      migrateSettings(true);
      const safe = safeStoredSettings(isRecord(settings) ? settings : {});
      writeJson(path.join(root, 'settings.json'), { ...defaults, ...safe, ...normalizeReadingAppearance(safe), aiProvider: safe.aiProvider === 'openai' ? 'openai' : 'ollama', translationStyleGuide: savedStyleGuide(safe.translationStyleGuide) }, { validBackup: validSettings, sanitizeBackup: safeStoredSettings });
    },
    lastUpdateCheckAt() { return Number(readJson(path.join(root, 'updates.json'), {}).lastCheckAt || 0); },
    saveUpdateCheckAt(value) { this.saveUpdateCheckState({ lastCheckAt: value }); },
    updateCheckState() { return readJson(path.join(root, 'updates.json'), {}); },
    saveUpdateCheckState(value) {
      const { skippedTag } = this.updateCheckState() || {};
      writeJson(path.join(root, 'updates.json'), { ...(skippedTag && { skippedTag }), ...value });
    },
    skipUpdate(tag) {
      writeJson(path.join(root, 'updates.json'), { ...this.updateCheckState(), skippedTag: tag });
    },
    glossary() {
      return readJson(path.join(root, 'glossary.json'), [], validGlossary,
        value => Array.isArray(value) ? value.filter(validTerm) : undefined);
    },
    saveGlossary(glossary) {
      if (!validGlossary(glossary)) throw new Error('Invalid terminology list. The limit is 500 terms.');
      writeJson(path.join(root, 'glossary.json'), glossary, { validBackup: validGlossary });
    },
    paper(id) {
      const safe = safeId(id);
      const recent = readRecent();
      const entry = readLibraryIndex(libraryIndexFile, recent.id).entries[safe];
      const record = readPaperRecord(paperPath(safe), safe, { entry, recentFile: recent.id === safe && recentBody });
      const paper = safeStoredPaper(record?.paper);
      if (record?.revision && paper === record.paper) checked.add(paperPath(safe));
      migratePaper(safe, false);
      if (!paper) return null;
      return entry ? { ...paper, libraryTitle: entry.libraryTitle, tags: [...entry.tags] } : paper;
    },
    lastPaperId() {
      const recent = readRecent();
      try { return availableRecord(recent.id, recent) ? recent.id : null; }
      catch { return null; }
    },
    markPaperOpened(id) {
      safeId(id);
      const previous = readRecent();
      const record = availableRecord(id, previous);
      if (!record) throw new Error('Paper could not be loaded.');
      // Keep the index-only path for an unchanged, already verified primary.
      if (!record.safeToCopy) migratePaper(id, true);
      if (previous.id !== id || !fs.existsSync(recentBody)) {
        // A fallback record may come from the backup. Never copy its damaged primary.
        if (record.paper) replaceText(recentBody, JSON.stringify(safeStoredPaper(record.paper), null, 2));
        else {
          const temporary = `${recentBody}.${process.pid}.tmp`;
          try {
            fs.copyFileSync(paperPath(id), temporary);
            replaceJsonFile(temporary, recentBody);
          } catch (error) {
            try { fs.unlinkSync(temporary); } catch { /* preserve the copy error */ }
            throw error;
          }
        }
      }
      const lastOpened = new Date().toISOString();
      writeJson(lastPaperFile, { id, openedAt: { ...previous.openedAt, [id]: lastOpened } }, { validBackup: validRecent });
      return { id, lastOpened };
    },
    savePaper(paper, onPaperWritten) {
      const id = safeId(paper?.id);
      if (!validPaper(paper, id)) throw new Error('Invalid paper workspace.');
      migratePaper(id, true);
      paper = safeStoredPaper(paper);
      const body = savePaperBody(paperPath(id), paper);
      onPaperWritten?.();
      const recent = readRecent();
      if (recent.id === id && (body.changed || !fs.existsSync(recentBody) || fs.readFileSync(recentBody, 'utf8') !== body.text)) {
        replaceText(recentBody, body.text);
      }
      const index = readLibraryIndex(libraryIndexFile, recent.id);
      index.entries[id] = libraryEntryFromPaper({ ...paper, updatedAt: body.value.updatedAt }, index.entries[id], body.revision);
      writeIndex(index);
    },
    updateLibraryMetadata({ id, title, tags }) {
      const safe = safeId(id);
      if (typeof title !== 'string' || !trimLibraryText(title) || !Array.isArray(tags)) throw new Error('Invalid library metadata.');
      const { index } = reconcileLibraryIndex();
      const entry = index.entries[safe];
      if (!entry) throw new Error('Library entry could not be found.');
      entry.libraryTitle = trimLibraryText(title);
      entry.tags = normalizeLibraryTags(tags);
      writeIndex(index);
      return librarySnapshot().library;
    },
    clearData(includeArchivedPdfs = false) {
      const removeCopies = includeArchivedPdfs === true;
      const workspaceCleanupWarning = clearWorkspaceFiles(root, removeCopies ? archiveCleanup.snapshot() : []);
      recovery = { restoreWarning: '', cleanupWarning: workspaceCleanupWarning };
      const result = removeCopies ? archiveCleanup.remove() : { archivedPdfsRemoved: 0 };
      return workspaceCleanupWarning ? { ...result, workspaceCleanupWarning } : result;
    },
    pendingArchivedPdfs: () => archiveCleanup.pendingCount(),
    retryArchiveCleanup: () => archiveCleanup.remove(),
    libraryPersistenceWarning() { return [recovery.restoreWarning, recovery.cleanupWarning, libraryPersistenceWarning].filter(Boolean).join(' '); },
    librarySnapshot,
    list: () => librarySnapshot().library
  };
}

function bootstrapSnapshot(store, version) {
  const { library, lastPaperId } = store.librarySnapshot();
  return { settings: store.settings(), glossary: store.glossary(), library, lastPaperId,
    libraryPersistenceWarning: store.libraryPersistenceWarning(), pendingArchivedPdfs: store.pendingArchivedPdfs(), version };
}

module.exports = { createStore, defaults, safeId, readJson, writeJson, bootstrapSnapshot };
