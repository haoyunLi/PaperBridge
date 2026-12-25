import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Pencil, Trash2 } from 'lucide-react';
import { trimLibraryText } from '../electron/library-metadata.mjs';
import { filterLibraryEntries, paragraphCount } from './library.mjs';
import { glossaryTermMatchesQuery } from './terminology.mjs';
import './library.css';

const openedDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function LibraryDetails({ item, current }) {
  const count = paragraphCount(item);
  const date = Date.parse(item.lastOpened);
  const progress = item.workspaceAvailable === false ? 'Saved workspace unavailable · Reimport the original'
    : count ? `${item.translatedCount ?? 0}/${count} translated` : 'Original PDF';
  return <small>
    {current && <strong className="library-open">Open · </strong>}
    {progress}{Number.isFinite(date) && ` · Opened ${openedDate.format(date)}`}
    {item.tags?.length > 0 && <span className="library-tags" title={item.tags.join(' · ')}>{item.tags.join(' · ')}</span>}
  </small>;
}

export function LibraryView({ entries, query, setQuery, scope, setScope, currentId, loadPaper, setModal, busy, onEditLabel, persistenceWarning }) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const search = useRef(null);
  const items = useMemo(() => filterLibraryEntries(entries, query, scope), [entries, query, scope]);
  function clearFilters() {
    setQuery(''); setScope('all'); setError('');
    search.current?.focus();
  }
  async function openItem(id) {
    if (busy || opening) return;
    setError('');
    setOpening(true);
    try {
      if (await loadPaper(id)) setModal(current => current === 'library' ? '' : current);
      else setError('Finish the current task or retry the workspace save before opening another paper.');
    } catch (cause) {
      setError(cause.message);
    } finally { setOpening(false); }
  }
  function submit(event) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (!event.repeat && items.length === 1) void openItem(items[0].id);
  }
  return <>
    <p>Saved on this PC with each paper’s translations, notes, bookmarks, and reading position.</p>
    <div className="library-controls">
      <div className="library-filters">
        <input ref={search} aria-label="Search titles and tags" placeholder="Search titles and tags" value={query}
          onChange={event => setQuery(event.target.value)} onKeyDown={submit} />
        <select aria-label="Translation progress" value={scope} onChange={event => setScope(event.target.value)}>
          <option value="all">All papers</option>
          <option value="started">In progress</option>
          <option value="complete">Translated</option>
        </select>
        <span role="status">{items.length} of {entries.length}</span>
        {(query || scope !== 'all') && <button className="library-clear" onClick={clearFilters}>Clear</button>}
      </div>
      {persistenceWarning && <div role="alert" className="notice error"><div className="notice-body">{persistenceWarning}</div></div>}
      {busy && <p>Finish or stop the current task before opening another paper.</p>}
      {error && <div role="alert" className="notice error"><div className="notice-body">{error}</div></div>}
    </div>
    {items.map((item, index) => <div className="library-entry" key={item.id} data-library-id={item.id} data-workspace-available={item.workspaceAvailable !== false}>
      <button className="modal-list-row" title={item.name} aria-current={item.id === currentId ? 'page' : undefined}
        disabled={busy || opening} onClick={() => openItem(item.id)}>
        <BookOpen size={17} />
        <span><b>{item.name}</b><LibraryDetails item={item} current={item.id === currentId} /></span>
      </button>
      <button className="icon-button" title="Edit library title and tags" aria-label={`Edit label for ${item.name}`} disabled={opening}
        onClick={event => onEditLabel(item, index, event.currentTarget.closest('.modal-body').scrollTop)}><Pencil size={16} /></button>
    </div>)}
    {!items.length && (entries.length ? <>
      <p>No matching papers. Try another title, tag or translation status.</p>
      <button className="button outline" onClick={clearFilters}>Show All Papers</button>
    </> : <p>No saved papers. Open a PDF or paste text to begin.</p>)}
  </>;
}

export function SavedTerminology({ glossary, saving, error, onRemove }) {
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState(null);
  const search = useRef(null);
  const confirmation = useRef(null);
  const rows = glossary.filter(term => glossaryTermMatchesQuery(term, query));
  useLayoutEffect(() => {
    if (pending) confirmation.current.showModal();
  }, [pending]);
  return <>
    <p>Approved terms guide future translations in the same language direction. Existing translations stay unchanged.</p>
    <input ref={search} aria-label="Search saved terms" placeholder="Search saved terms" value={query} onChange={event => setQuery(event.target.value)} />
    {rows.map(term => <div className="term-row" key={JSON.stringify([term.sourceLanguage, term.targetLanguage, term.source])}>
      <span><b>{term.source}</b> → {term.target}<small>{term.sourceLanguage} → {term.targetLanguage}</small></span>
      <button className="icon-button" aria-label={`Remove ${term.source}`} title="Remove…" disabled={saving} onClick={() => setPending(term)}><Trash2 size={16} /></button>
    </div>)}
    {error && <p role="alert" className="selection-lookup-message error">{error}</p>}
    {!rows.length && <>
      <p role="status">{glossary.length ? 'No matching terms. Try another word or translation.' : 'No saved terms yet. Select a phrase in Reader to add one.'}</p>
      {trimLibraryText(query) && <button className="button outline" onClick={() => { setQuery(''); search.current?.focus(); }}>Clear Search</button>}
    </>}
    <dialog ref={confirmation} className="term-confirm" role="alertdialog" aria-labelledby="remove-term-title" aria-describedby="remove-term-summary"
      onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }} onClose={() => setPending(null)}>
      <h3 id="remove-term-title">Remove saved term?</h3>
      <p id="remove-term-summary">{pending?.source} → {pending?.target}<br />Existing translations stay unchanged.</p>
      <div className="row">
        <button className="button outline" onClick={() => confirmation.current.close()}>Cancel</button>
        <button className="button danger" disabled={saving || !pending} onClick={() => {
          confirmation.current.close(); void onRemove(pending); search.current?.focus();
        }}>Remove</button>
      </div>
    </dialog>
  </>;
}
