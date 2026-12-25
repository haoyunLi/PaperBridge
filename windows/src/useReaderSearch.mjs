import { startTransition, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { trimWhitespace } from './sectionHeadings.mjs';
import { currentReaderMatch, readerMatchMode, readerMatchRanges, readerSearchResults } from './textSearch.mjs';

function revealMatch(id, results) {
  const card = document.getElementById(`block-${id}`);
  if (!card) return;
  card.scrollIntoView({ behavior: 'instant', block: 'start' });
  const host = card.closest('.main-scroll');
  // A short window may show only the header, or the side that did not match.
  const hit = [...card.querySelectorAll('[data-kind]')].find(node =>
    results.matches.get(id)?.[node.dataset.kind] && node.getClientRects().length);
  if (host && hit && hit.getBoundingClientRect().top > host.getBoundingClientRect().bottom - 26) {
    hit.scrollIntoView({ behavior: 'instant', block: 'start' });
  }
}

export function useReaderSearch(blocks) {
  const [searchText, setSearchText] = useState('');
  const [renderedQuery, setQuery] = useState('');
  const [target, setTarget] = useState(null);
  const revealQuery = useRef(null);
  const search = trimWhitespace(searchText) ? searchText : '';
  const searching = search !== renderedQuery;
  const results = useMemo(() => readerSearchResults(blocks || [], renderedQuery), [blocks, renderedQuery]);
  const currentMatch = searching ? null : currentReaderMatch(results, target);

  // Keep input updates urgent. A later keystroke can supersede an unfinished
  // result render. History restoration and clearing must update synchronously.
  function setSearch(value, targetID = null, typing = false) {
    const query = trimWhitespace(value) ? value : '';
    revealQuery.current = typing && query ? query : null;
    setSearchText(value);
    const update = () => { setQuery(query); setTarget(targetID); };
    if (typing && query) startTransition(update);
    else update();
  }

  useLayoutEffect(() => {
    if (searching || revealQuery.current !== search) return;
    revealQuery.current = null;
    if (currentMatch) revealMatch(currentMatch.id, results);
  }, [search, searching, currentMatch?.id, results]);

  function moveMatch(backward = false) {
    if (!currentMatch) return;
    const count = results.blocks.length;
    const index = (currentMatch.index + (backward ? count - 1 : 1)) % count;
    const id = results.blocks[index].id;
    setTarget(id);
    revealMatch(id, results);
  }

  return { searchText, search, setSearch, results, currentMatch, moveMatch, searching };
}

export function useReaderMatchHighlights(host, results, displayMode, domText, textRangeAt) {
  useLayoutEffect(() => {
    if (!host.current || !results?.needle || !CSS.highlights) return;
    const paint = new Highlight();
    CSS.highlights.set('paperbridge-reader-search', paint);
    function mark(element) {
      const rich = Boolean(element.querySelector('[data-markdown-host]'));
      const ranges = readerMatchRanges(domText(element, rich), results.needle);
      for (const { start, length } of ranges) {
        const range = textRangeAt(element, start, length, rich);
        if (range) paint.add(range);
      }
    }
    // A common word can occur thousands of times. Delay the DOM work for
    // distant passages until they approach the viewport.
    const observer = results.blocks.length > 80 ? new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        mark(target);
      }
    }, { root: host.current, rootMargin: '500px' }) : null;
    for (const element of host.current.querySelectorAll('.reader-list [data-block-id][data-kind]')) {
      const match = results.matches.get(Number(element.dataset.blockId));
      const mode = readerMatchMode(displayMode, match);
      if (!match?.[element.dataset.kind] || (mode !== 'bilingual' && mode !== element.dataset.kind)) continue;
      if (observer) observer.observe(element);
      else mark(element);
    }
    return () => {
      observer?.disconnect();
      CSS.highlights.delete('paperbridge-reader-search');
    };
  }, [host, results, displayMode, domText, textRangeAt]);
}
