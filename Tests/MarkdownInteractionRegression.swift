import AppKit
import WebKit

@main
struct MarkdownInteractionRegression {
    @MainActor
    static func main() async throws {
        _ = NSApplication.shared
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.userContentController.addUserScript(WKUserScript(
            source: MarkdownPreviewView.Coordinator.selectionBridgeScript,
            injectionTime: .atDocumentEnd, forMainFrameOnly: true
        ))
        let coordinator = MarkdownPreviewView.Coordinator()
        configuration.userContentController.add(coordinator, name: MarkdownPreviewView.Coordinator.selectionMessageName)
        let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 700, height: 400), configuration: configuration)
        let paragraphs = (0..<80).map { "<p id='p\($0)'>Paragraph \($0) has a repeated gene then gene.</p>" }.joined()
        view.navigationDelegate = coordinator
        coordinator.loadID = UUID()
        coordinator.isLoading = true
        coordinator.onSelection = { _ in }
        coordinator.activeNavigation = view.loadHTMLString("<html><style>p { height: 60px }</style><article>\(paragraphs)</article></html>", baseURL: nil)
        for _ in 0..<100 {
            try await Task.sleep(for: .milliseconds(50))
            if !coordinator.isLoading { break }
        }
        precondition(!coordinator.isLoading && coordinator.activeNavigation == nil, "WebKit load did not finish")
        let result = try await view.callAsyncJavaScript(#"""
        const p = document.getElementById('p40');
        const context = p.textContent;
        const entry = { quote: 'gene', context, locator: paperBridge.locator(p),
                        rangeLocation: context.lastIndexOf('gene'), rangeLength: 4,
                        side: 'original', highlight: 'amber', hasNote: true };
        if (!paperBridge.navigate(entry)) throw Error('Cannot navigate to a valid anchor');
        if (getSelection().getRangeAt(0).startOffset !== entry.rangeLocation) throw Error('Wrong repeated word');
        const position = paperBridge.snapshot();
        const positionBlock = [...document.querySelectorAll('p')].find(b => b.textContent === position.blockText);
        const selected = getSelection().toString();
        paperBridge.applyAnnotations([entry]);
        if (getSelection().toString() !== selected) throw Error('Highlight destroyed the selection');
        if (Math.abs(window.scrollY - position.y) > 2) throw Error('Highlight moved the reading position');
        const extra = document.createElement('p'); extra.textContent = 'Inserted translation';
        document.querySelector('article').prepend(extra);
        if (!paperBridge.navigate(entry)) throw Error('Stable anchor failed after insertion');
        if (getSelection().anchorNode.parentElement !== p) throw Error('Anchor jumped to another block');
        window.scrollTo(0, 0);
        paperBridge.restore(position);
        if (Math.abs(positionBlock.getBoundingClientRect().top - position.offset) > 2) throw Error('Block-relative position did not restore');
        const ambiguous = { ...entry, locator: 'web:missing', context: 'not in document' };
        if (paperBridge.navigate(ambiguous)) throw Error('Missing anchor silently chose an arbitrary match');
        const emoji = document.createElement('p'); emoji.textContent = 'A 🧬 gene then gene';
        document.querySelector('article').append(emoji);
        const unicodeEntry = { ...entry, context: emoji.textContent, locator: paperBridge.locator(emoji),
                               rangeLocation: emoji.textContent.lastIndexOf('gene') };
        if (!paperBridge.navigate(unicodeEntry) || getSelection().toString() !== 'gene') throw Error('UTF-16 range mismatch');
        paperBridge.setDefaultSide('translation');
        const translatedEntry = { ...unicodeEntry, locator: 'web:missing', side: 'translation' };
        if (!paperBridge.navigate(translatedEntry)) throw Error('Translation-only context could not recover');
        if (!paperBridge.locator(emoji).startsWith('web:block:t:')) throw Error('Translation-only anchor used original side');
        const twin = emoji.cloneNode(true);
        emoji.after(twin);
        if (paperBridge.navigate(translatedEntry)) throw Error('Ambiguous context recovered to the first copy');
        if (!paperBridge.navigate({ ...translatedEntry, locator: paperBridge.locator(twin) }) ||
            getSelection().anchorNode.parentElement !== twin) throw Error('Duplicate ordinal ignored');
        paperBridge.setDefaultSide('original');
        twin.classList.add('paperbridge-translation');
        if (!paperBridge.navigate(translatedEntry) || getSelection().anchorNode.parentElement !== twin)
          throw Error('Translation context crossed to its original');
        if (!paperBridge.navigate({ ...translatedEntry, locator: paperBridge.locator(emoji) }) ||
            getSelection().anchorNode.parentElement !== twin) throw Error('Stale locator selected the wrong side');
        const old = paperBridge.locator(twin);
        twin.firstChild.data = 'Changed text';
        if (paperBridge.locator(twin) === old || paperBridge.navigate(translatedEntry))
          throw Error('Text update kept a stale anchor');
        return true;
        """#, in: nil, contentWorld: .page)
        precondition(result as? Bool == true)
        // Count actual DOM scans and layout reads instead of checking a machine-specific time.
        let work = try await view.callAsyncJavaScript(#"""
        const article = document.querySelector('article');
        article.innerHTML = Array.from({length: 1000}, (_, i) =>
          '<p>Study paragraph ' + i + ' with the term gene. ' + 'Evidence. '.repeat(16) + '</p>').join('');
        const target = article.lastElementChild;
        const context = target.textContent;
        let scans = 0, rects = 0;
        const scan = document.querySelectorAll, rect = Element.prototype.getBoundingClientRect;
        document.querySelectorAll = function (...args) { scans++; return scan.apply(this, args); };
        Element.prototype.getBoundingClientRect = function () { rects++; return rect.call(this); };
        const start = performance.now();
        const locator = paperBridge.locator(target);
        const entry = { quote: 'gene', context, locator, side: 'original',
                        rangeLocation: context.indexOf('gene'), rangeLength: 4, highlight: 'amber' };
        for (let i = 0; i < 50; i++) {
          if (paperBridge.locator(target) !== locator) throw Error('Unstable locator');
        }
        if (CSS.highlights && typeof Highlight !== 'undefined') {
          paperBridge.applyAnnotations(Array(50).fill(entry));
          if (CSS.highlights.get('paperbridge-amber')?.size !== 50) throw Error('Missing highlight');
        }
        const elapsed = performance.now() - start;
        window.scrollTo(0, article.scrollHeight);
        const end = paperBridge.snapshot();
        if (end.blockIndex < 900) throw Error('Did not scroll near the last paragraph');
        rects = 0;
        for (let i = 0; i < 10; i++) {
          window.scrollBy(0, -80);
          const position = paperBridge.snapshot();
          if (position.blockIndex !== Array.from(article.children).findIndex(p => rect.call(p).bottom > 0))
            throw Error('Cached position disagrees with live layout');
        }
        document.querySelectorAll = scan;
        Element.prototype.getBoundingClientRect = rect;
        article.firstElementChild.style.height = '900px';
        if (paperBridge.snapshot().blockIndex !== Array.from(article.children).findIndex(p => rect.call(p).bottom > 0))
          throw Error('Layout change did not invalidate recorded positions');
        return { scans, rects, elapsed };
        """#, in: nil, contentWorld: .page) as! [String: NSNumber]
        print("WebKit 1,000 blocks: \(work)")
        precondition(work["scans"]!.intValue <= 2, "Selection or annotations repeatedly scanned the paper")
        precondition(work["rects"]!.intValue <= 20, "Back-scrolling remeasured preceding blocks")
        MarkdownPreviewView.dismantleNSView(view, coordinator: coordinator)
        precondition(view.navigationDelegate == nil && coordinator.loadID == nil &&
                     coordinator.activeNavigation == nil && coordinator.onSelection == nil,
                     "Detached preview still accepts callbacks")
        print("Markdown interaction regression tests passed (navigation, repeated words, incremental highlights, position, changed layout, Unicode).")
    }
}
