export const isPdfScope = scope => scope === 'pdf' || scope === 'paperPdf';
export const pdfAnnotationScope = item => item?.scope === 'paperPdf' ? 'paperPdf' : 'pdf';

// The PDF text layer stores raw offsets for annotations. Lookup sees a second,
// visible coordinate system with clipped spans removed and line breaks as spaces.
export function pdfLookupContext(visiblePage, visiblePrefix, quote) {
  // All three fragments are whitespace-normalized and trimmed. A space at
  // their boundary belongs to the page, but neither of the trimmed fragments.
  const at = visiblePrefix.length + (visiblePage[visiblePrefix.length] === ' ' ? 1 : 0);
  if (!visiblePage.startsWith(visiblePrefix) || !visiblePage.startsWith(quote, at)) {
    return { context: quote, contextOffset: 0 };
  }
  return { context: visiblePage, contextOffset: at };
}

export function pdfAnchors(item) {
  if (item?.anchors != null) return Array.isArray(item.anchors) && item.anchors.every(anchor => anchor && typeof anchor === 'object') ? item.anchors : [];
  return item ? [{ page: item.page, offset: item.offset, text: item.text, pageText: item.pageText }] : [];
}

export function canRecheckPdfPageGap(item) {
  if (!item?.needsReview) return false;
  const anchors = pdfAnchors(item);
  return completePageChain(item, anchors) &&
    anchors.some((anchor, index) => index > 0 && anchor.page > anchors[index - 1].page + 1);
}

export function resolvedPdfOffset(item, anchor, pageText) {
  if (item.needsReview || typeof anchor.text !== 'string' || !anchor.text) return null;
  const { offset, text } = anchor;
  if (Number.isSafeInteger(offset) && offset >= 0 && pageText.startsWith(text, offset)) return offset;
  if (item.anchors != null) return null;
  // Older notes stored a single page and quote. Only that same page can recover a unique match.
  const first = pageText.indexOf(text);
  return first >= 0 && first === pageText.lastIndexOf(text) ? first : null;
}

// A PDFKit selection is all-or-nothing across pages. Only check annotations
// in view, and request at most one extra text layer at a time for distant anchors.
export function pdfAnnotationPlan(items, pageCount, statuses, isMounted) {
  let checkPage;
  const paintable = items.filter(item => {
    if (!item || item.needsReview) return false;
    const anchors = pdfAnchors(item);
    if (!canLocatePdfAnnotation(item, anchors) || anchors.at(-1).page > pageCount) return false;
    if (anchors.length === 1) return true;
    if (!anchors.some(anchor => isMounted(anchor.page))) return false;
    for (const anchor of anchors) {
      const { page } = anchor;
      const status = statuses[page];
      if (!status && !isMounted(page)) checkPage ??= page;
      if (typeof status?.anchorText !== 'string' || resolvedPdfOffset(item, anchor, status.anchorText) === null) return false;
    }
    return true;
  });
  return { paintable: paintable.length === items.length ? items : paintable, checkPage };
}

export function pdfAnchorKey(item) {
  return pdfAnchors(item).map(({ page, offset, text }) => [page, offset, text]);
}

// Only group entries whose entire range can be identified. Legacy single-page
// quotes without offsets may still be recovered when the PDF is opened.
function orderedPages(item, anchors) {
  return anchors.length > 0 && anchors[0].page === item.page && anchors.every(({ page }, index) =>
    Number.isSafeInteger(page) && page > (anchors[index - 1]?.page ?? 0));
}

function completePageChain(item, anchors) {
  return orderedPages(item, anchors) && anchors.every(({ offset, text }) =>
    Number.isSafeInteger(offset) && offset >= 0 && typeof text === 'string' && text.length > 0);
}

export function pdfAnnotationIdentity(item) {
  const anchors = pdfAnchors(item);
  return completePageChain(item, anchors) ? anchors.map(({ page, offset, text }) => [page, offset, text]) : null;
}

export function canLocatePdfAnnotation(item, anchors = pdfAnchors(item)) {
  // An old quote may lack an offset, but it still needs a source page.
  // An explicit page chain must be coherent before looking at any PDF text.
  if (item?.anchors != null) return completePageChain(item, anchors);
  return Number.isSafeInteger(item?.page) && item.page > 0 && typeof item.text === 'string' && item.text.length > 0;
}

export function samePdfSelection(item, selection) {
  if (item?.page !== selection?.page || pdfAnnotationScope(item) !== pdfAnnotationScope(selection)) return false;
  const left = pdfAnchors(item);
  const right = pdfAnchors(selection);
  return left.length > 0 && left.length === right.length && left.every(({ page, offset, text }, index) =>
    page === right[index].page && offset === right[index].offset && text === right[index].text
  );
}

export function storedPdfAnchors(selection) {
  return selection.anchors?.map(({ page, offset, text }) => ({ page, offset, text }));
}

export function validPdfSelection(selection) {
  if (!isPdfScope(selection?.scope)) return false;
  const anchors = pdfAnchors(selection);
  return anchors.length > 0 && anchors[0].page === selection.page && anchors.every(({ page, offset, text, pageText }, index) =>
    Number.isInteger(page) && page > (anchors[index - 1]?.page ?? 0) &&
    Number.isInteger(offset) && offset >= 0 && typeof text === 'string' && Boolean(text) &&
    typeof pageText === 'string' && pageText.slice(offset, offset + text.length) === text
  );
}

export function sourcePageLabel(page, endPage) {
  if (!Number.isSafeInteger(page) || page < 1) return '';
  return Number.isSafeInteger(endPage) && endPage > page ? `pages ${page}–${endPage}` : `page ${page}`;
}

export function pdfPageLabel(item) {
  const anchors = pdfAnchors(item);
  return sourcePageLabel(item.page, orderedPages(item, anchors) ? anchors.at(-1).page : undefined);
}
