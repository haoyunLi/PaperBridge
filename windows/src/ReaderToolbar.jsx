import React from 'react';
import { ChevronDown, ChevronUp, Undo2, X } from 'lucide-react';
import './reader-toolbar.css';

const modes = [
  { value: 'bilingual', label: 'Bilingual' },
  { value: 'source', label: 'Original' },
  { value: 'translation', label: 'Translation' }
];

export default function ReaderToolbar({ displayMode, onDisplayMode, search, onSearch, searchRef, canUndo, onUndo, onUndoParagraph,
  count, currentMatch, onMoveMatch, searching }) {
  const done = () => {
    onSearch('');
    searchRef.current?.blur();
    document.querySelector('[data-reading-list]')?.focus({ preventScroll: true });
  };
  return <div className="reader-top" role="region" aria-label="Reader controls">
    <div className="reader-display-modes" role="radiogroup" aria-label="Reading mode">
      {modes.map(mode => <label key={mode.value}>
        <input type="radio" name="reader-display-mode" value={mode.value} checked={displayMode === mode.value}
          onChange={() => onDisplayMode(mode.value)} />
        <span>{mode.label}</span>
      </label>)}
    </div>
    <div className="reader-search">
      <input ref={searchRef} className="search" aria-label="Search original or translation"
        aria-keyshortcuts="Control+F" placeholder="Search original or translation" value={search}
        onChange={event => onSearch(event.target.value)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
          if (event.key !== 'Escape' && event.key !== 'Enter') return;
          event.preventDefault();
          event.stopPropagation();
          if (event.key === 'Escape') done();
          else onMoveMatch(event.shiftKey);
        }} />
      {search && <button className="icon-button clear-reader-search" aria-label="Clear search" title="Clear search and return to your place (Esc)"
        onClick={() => { onSearch(''); searchRef.current?.focus({ preventScroll: true }); }}><X size={14} /></button>}
    </div>
    {onUndoParagraph && <button className="button outline" onClick={onUndoParagraph}>Undo paragraph edit</button>}
    <button className="icon-button undo-button" aria-label="Undo last change" title="Undo last change"
      disabled={!canUndo} onClick={onUndo}><Undo2 size={16} /></button>
    {(searching || count !== null) && <div className="reader-search-results">
      <span role="status" aria-live="polite" aria-atomic="true">{searching ? 'Searching…' : currentMatch
        ? `${currentMatch.index + 1} of ${count} ${count === 1 ? 'paragraph' : 'paragraphs'}` : 'No matching paragraphs'}</span>
      {currentMatch && <>
        <button className="icon-button" aria-label="Previous match" title="Previous matching paragraph (Ctrl+Shift+G)"
          aria-keyshortcuts="Control+Shift+G" disabled={count < 2} onClick={() => onMoveMatch(true)}><ChevronUp size={16} /></button>
        <button className="icon-button" aria-label="Next match" title="Next matching paragraph (Enter or Ctrl+G)"
          aria-keyshortcuts="Control+G" disabled={count < 2} onClick={() => onMoveMatch(false)}><ChevronDown size={16} /></button>
      </>}
      <button className="reader-search-done" title="End search and return to your place (Esc)" onClick={done}>Done</button>
    </div>}
  </div>;
}
