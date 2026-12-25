import AppKit
import SwiftUI
import WebKit

struct MarkdownPreviewView: NSViewRepresentable {
    @Environment(\.readingAppearance) private var readingAppearance
    let markdown: String
    let title: String
    let resourceDirectory: URL?
    var presentation: MarkdownPreviewPresentation = .document
    var selectionScope: TextSelectionScope?
    var defaultSelectionSide: ReaderTextSide = .original
    var annotations: [PaperAnnotation] = []
    var navigationRequest: AnnotationNavigationRequest?
    var readingPosition: ReadingPosition?
    var onPositionChange: ((ReadingPosition) -> Void)?
    var onNavigationFailure: (() -> Void)?
    var onSelection: ((ReaderTextSelection) -> Void)?

    // Every embedded equation or table gets its own web view. Share the
    // immutable bundled script instead of reading it on each creation.
    private static let mathJaxScript: WKUserScript? = {
        guard let url = Bundle.main.url(forResource: "tex-svg-full", withExtension: "js"),
              let source = try? String(contentsOf: url, encoding: .utf8) else { return nil }
        return WKUserScript(source: source, injectionTime: .atDocumentEnd, forMainFrameOnly: true)
    }()

    struct RenderInput: Equatable {
        let markdown: String
        let title: String
        let resourceDirectory: URL?
        let presentation: MarkdownPreviewPresentation
        let appearance: ReadingAppearance?
    }

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeNSView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true

        let mathConfiguration = """
        window.MathJax = {
          tex: {
            inlineMath: [['$', '$'], ['\\\\(', '\\\\)']],
            displayMath: [['$$', '$$'], ['\\\\[', '\\\\]']],
            processEscapes: true
          },
          svg: { fontCache: 'local' },
          options: { skipHtmlTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'] }
        };
        """
        configuration.userContentController.addUserScript(
            WKUserScript(
                source: mathConfiguration,
                injectionTime: .atDocumentStart,
                forMainFrameOnly: true
            )
        )
        configuration.userContentController.add(
            context.coordinator,
            name: Coordinator.selectionMessageName
        )
        configuration.userContentController.addUserScript(
            WKUserScript(
                source: Coordinator.selectionBridgeScript + "\nwindow.paperBridge?.setDefaultSide('\(defaultSelectionSide.rawValue)');",
                injectionTime: .atDocumentEnd,
                forMainFrameOnly: true
            )
        )

        if let script = Self.mathJaxScript {
            configuration.userContentController.addUserScript(script)
        }

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = context.coordinator
        webView.setValue(false, forKey: "drawsBackground")
        webView.allowsMagnification = true
        webView.magnification = 1
        webView.isInspectable = false
        return webView
    }

    func updateNSView(_ webView: WKWebView, context: Context) {
        let coordinator = context.coordinator
        coordinator.selectionScope = selectionScope
        let sideChanged = coordinator.defaultSelectionSide != defaultSelectionSide
        coordinator.defaultSelectionSide = defaultSelectionSide
        coordinator.onSelection = onSelection
        let annotationsChanged = coordinator.annotations != annotations
        coordinator.annotations = annotations
        coordinator.navigationRequest = navigationRequest
        coordinator.onNavigationFailure = onNavigationFailure
        coordinator.onPositionChange = onPositionChange

        // Most updates only change position, selection or notes. Skip the
        // full Markdown copy, digest and render for an unchanged document.
        let input = RenderInput(markdown: markdown, title: title, resourceDirectory: resourceDirectory,
                                presentation: presentation, appearance: readingAppearance?.clamped)
        guard coordinator.renderInput != input else {
            if !coordinator.isLoading && (annotationsChanged || sideChanged) {
                coordinator.applyAnnotations(in: webView)
            }
            coordinator.navigateIfNeeded(in: webView)
            return
        }
        if coordinator.renderInput == nil { coordinator.savedPosition = readingPosition }
        let capturePosition = webView.url != nil && !coordinator.isLoading
        let loadID = UUID()
        coordinator.renderInput = input
        coordinator.loadID = loadID
        coordinator.isLoading = true
        coordinator.activeNavigation = nil
        let fingerprint = Hashing.sha256(
            markdown + "|" + title + "|" + (resourceDirectory?.path ?? "") + "|" +
                presentation.rawValue + "|\(input.appearance?.fontSize ?? 17)|\(input.appearance?.lineSpacing ?? 5)|\(input.appearance?.contentWidth ?? 920)"
        )
        let html = MarkdownPreviewHTMLRenderer.render(
            markdown: markdown,
            title: title,
            presentation: presentation,
            appearance: readingAppearance
        )
        let root = usableResourceDirectory() ?? previewCacheDirectory()
        coordinator.allowedRoot = root.standardizedFileURL

        let load = { [weak coordinator, weak webView] in
            guard let coordinator, let webView, coordinator.loadID == loadID else { return }
            do {
                try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
                let previewURL = root.appendingPathComponent(".paperbridge-preview-\(fingerprint.prefix(16)).html")
                try Data(html.utf8).write(to: previewURL, options: .atomic)
                coordinator.activeNavigation = webView.loadFileURL(previewURL, allowingReadAccessTo: root)
            } catch {
                coordinator.activeNavigation = webView.loadHTMLString(html, baseURL: root)
            }
        }
        if capturePosition {
            webView.evaluateJavaScript("window.paperBridge?.snapshot()") { [weak coordinator] value, _ in
                guard let coordinator, coordinator.loadID == loadID else { return }
                if let position = Coordinator.decodePosition(value) { coordinator.savedPosition = position }
                load()
            }
        } else {
            load()
        }
    }

    static func dismantleNSView(_ webView: WKWebView, coordinator: Coordinator) {
        // A pending JavaScript snapshot must not start another load after close.
        coordinator.loadID = nil
        coordinator.activeNavigation = nil
        coordinator.renderInput = nil
        coordinator.annotations = []
        coordinator.navigationRequest = nil
        coordinator.onPositionChange = nil
        coordinator.onSelection = nil
        coordinator.onNavigationFailure = nil
        webView.navigationDelegate = nil
        webView.stopLoading()
        webView.configuration.userContentController.removeScriptMessageHandler(
            forName: Coordinator.selectionMessageName
        )
    }

    private func usableResourceDirectory() -> URL? {
        guard let resourceDirectory,
              FileManager.default.fileExists(atPath: resourceDirectory.path) else { return nil }
        return resourceDirectory
    }

    private func previewCacheDirectory() -> URL {
        let cacheRoot = FileManager.default.urls(
            for: .cachesDirectory,
            in: .userDomainMask
        ).first ?? FileManager.default.temporaryDirectory
        return cacheRoot
            .appendingPathComponent("PaperBridge", isDirectory: true)
            .appendingPathComponent("MarkdownPreview", isDirectory: true)
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
        static let selectionMessageName = "paperBridgeSelection"
        static let selectionBridgeScript = #"""
        (() => {
          if (window.__paperBridgeSelectionBridgeInstalled) return;
          window.__paperBridgeSelectionBridgeInstalled = true;
          const blockSelector = 'p,h1,h2,h3,h4,h5,h6,blockquote,td,th,figcaption,.list-item,pre';

          function elementFor(node) {
            return node && node.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
          }

          function captureSelection() {
            const selection = window.getSelection();
            if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;
            const text = selection.toString();
            if (!text || !text.trim()) return;

            const range = selection.getRangeAt(0);
            const article = document.querySelector('article');
            if (!article || !article.contains(range.commonAncestorContainer)) return;

            const startElement = elementFor(range.startContainer);
            const endElement = elementFor(range.endContainer);
            let block = startElement?.closest(blockSelector) || article;
            if (!block.contains(endElement)) block = article;

            const prefix = document.createRange();
            prefix.selectNodeContents(block);
            prefix.setEnd(range.startContainer, range.startOffset);
            window.webkit?.messageHandlers?.paperBridgeSelection?.postMessage({
              text,
              context: block.textContent || text,
              rangeLocation: prefix.toString().length,
              rangeLength: text.length,
              locator: block === article ? 'web:article' : window.paperBridge.locator(block),
              translationRegion: !!startElement?.closest('.paperbridge-translation')
            });
          }

          document.addEventListener('mouseup', () => setTimeout(captureSelection, 0), true);
          document.addEventListener('keyup', event => {
            if (event.shiftKey || event.key.startsWith('Arrow')) {
              setTimeout(captureSelection, 0);
            }
          }, true);

          // The WebView can outlive many selection, scroll, and note changes.
          // Build indexes lazily; MathJax or newly inserted content can change them.
          let cachedBlocks, anchors, bottoms = [];
          function resetLayout() { bottoms = []; }
          function invalidate() {
            cachedBlocks = anchors = null;
            resetLayout();
          }
          const mutations = new MutationObserver(invalidate);
          mutations.observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
          window.addEventListener('resize', resetLayout);
          document.addEventListener('load', resetLayout, true);
          document.fonts?.addEventListener('loadingdone', resetLayout);
          const article = document.querySelector('article');
          if (article) new ResizeObserver(resetLayout).observe(article);
          function blocks() {
            // A caller may query synchronously, before the observer callback runs.
            if (mutations.takeRecords().length) invalidate();
            return cachedBlocks ??= Array.from(document.querySelectorAll(blockSelector));
          }

          let defaultSide = 'original';
          const isTranslation = block => defaultSide === 'translation' || !!block.closest('.paperbridge-translation');
          function locator(block) {
            return indexFor(blocks()).byBlock.get(block);
          }
          function indexFor(candidates) {
            if (anchors) return anchors;
            const counts = new Map(), byBlock = new Map(), byID = new Map();
            const byText = { original: new Map(), translation: new Map() };
            for (const block of candidates) {
              const source = block.textContent || '', translated = isTranslation(block);
              let hash = 2166136261;
              for (const char of source) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
              const key = `${translated ? 't' : 'o'}:${hash >>> 0}`;
              const ordinal = counts.get(key) || 0;
              counts.set(key, ordinal + 1);
              const id = `web:block:${key}:${ordinal}`;
              byBlock.set(block, id);
              byID.set(id, block);
              const side = translated ? byText.translation : byText.original;
              side.set(source, side.has(source) ? null : block); // Ambiguous fallback.
            }
            return anchors = { byBlock, byID, byText };
          }
          function textRange(root, start, length) {
            if (start < 0 || length <= 0) return null;
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            let offset = 0, first = null, last = null, firstOffset = 0, lastOffset = 0, node;
            while ((node = walker.nextNode())) {
              const next = offset + node.nodeValue.length;
              if (!first && start >= offset && start < next) { first = node; firstOffset = start - offset; }
              if (first && start + length <= next) { last = node; lastOffset = start + length - offset; break; }
              offset = next;
            }
            if (!first || !last) return null;
            const range = document.createRange();
            range.setStart(first, firstOffset); range.setEnd(last, lastOffset);
            return range;
          }
          function resolve(entry) {
            const candidates = blocks();
            let root = null;
            if (entry.locator === 'web:article') root = document.querySelector('article');
            else if (entry.locator?.startsWith('web:block:')) {
              root = indexFor(candidates).byID.get(entry.locator);
            }
            else if (/^web:\d+$/.test(entry.locator || '')) root = candidates[Number(entry.locator.slice(4))];
            if (root && entry.locator !== 'web:article' && entry.side &&
                isTranslation(root) !== (entry.side === 'translation')) root = null;
            if (root && entry.context && root.textContent !== entry.context) root = null;
            if (!root && entry.context) {
              const side = entry.side === 'translation' ? 'translation' : 'original';
              root = indexFor(candidates).byText[side].get(entry.context);
            }
            if (!root) return null;
            const source = root.textContent || '';
            let start = entry.rangeLocation;
            if (source.slice(start, start + entry.rangeLength) !== entry.quote) {
              start = source.indexOf(entry.quote);
              if (start < 0 || source.indexOf(entry.quote, start + 1) >= 0) return null;
            }
            return textRange(root, start, entry.quote.length);
          }
          function snapshot() {
            const candidates = blocks();
            const y = window.scrollY;
            // Lazily measure only as far as we have read. Prefix maxima keep
            // binary search correct even for nested blocks and table cells.
            let bottom = bottoms.at(-1) ?? -Infinity;
            while (bottoms.length < candidates.length && bottom <= y) {
              const rect = candidates[bottoms.length].getBoundingClientRect();
              if (rect.height || rect.width) bottom = Math.max(bottom, rect.bottom + y);
              bottoms.push(bottom);
            }
            let low = 0, high = bottoms.length;
            while (low < high) {
              const mid = Math.floor((low + high) / 2);
              if (bottoms[mid] > y) high = mid; else low = mid + 1;
            }
            const block = candidates[low];
            return { x: window.scrollX, y, blockIndex: block ? low : -1,
                     blockText: block?.textContent || null, offset: block?.getBoundingClientRect().top || 0 };
          }
          function restore(position) {
            if (!position) return;
            const candidates = blocks();
            let block = candidates[position.blockIndex];
            if (!block || block.textContent !== position.blockText) {
              const matches = candidates.filter(b => b.textContent === position.blockText);
              block = matches.length === 1 ? matches[0] : null;
            }
            const y = block ? window.scrollY + block.getBoundingClientRect().top - (position.offset || 0) : position.y;
            window.scrollTo(position.x || 0, y || 0);
          }
          window.paperBridge = {
            locator, snapshot, restore,
            setDefaultSide(side) {
              if (side !== defaultSide) { defaultSide = side; anchors = null; }
            },
            applyAnnotations(entries) {
              if (!window.CSS?.highlights || typeof Highlight === 'undefined') return;
              const buckets = { amber: [], teal: [], coral: [], note: [] };
              Object.keys(buckets).forEach(name => CSS.highlights.delete(`paperbridge-${name}`));
              entries.forEach(entry => {
                const range = resolve(entry);
                if (!range) return;
                if (buckets[entry.highlight]) buckets[entry.highlight].push(range);
                if (entry.hasNote) buckets.note.push(range);
              });
              Object.entries(buckets).forEach(([name, ranges]) => {
                if (ranges.length) CSS.highlights.set(`paperbridge-${name}`, new Highlight(...ranges));
              });
            },
            navigate(entry) {
              const range = resolve(entry);
              if (!range) return false;
              const rect = range.getBoundingClientRect();
              window.scrollTo(window.scrollX, window.scrollY + rect.top - window.innerHeight * 0.25);
              const selection = window.getSelection();
              selection.removeAllRanges(); selection.addRange(range);
              return true;
            }
          };
          let scrollTimer;
          window.addEventListener('scroll', () => {
            clearTimeout(scrollTimer);
            scrollTimer = setTimeout(() => {
              window.webkit?.messageHandlers?.paperBridgeSelection?.postMessage({ position: snapshot() });
            }, 180);
          }, { passive: true });
        })();
        """#

        var renderInput: RenderInput?
        var loadID: UUID?
        var activeNavigation: WKNavigation?
        var allowedRoot: URL?
        var selectionScope: TextSelectionScope?
        var defaultSelectionSide: ReaderTextSide = .original
        var onSelection: ((ReaderTextSelection) -> Void)?
        var annotations: [PaperAnnotation] = []
        var navigationRequest: AnnotationNavigationRequest?
        var lastNavigationID: UUID?
        var savedPosition: ReadingPosition?
        var onPositionChange: ((ReadingPosition) -> Void)?
        var onNavigationFailure: (() -> Void)?
        var isLoading = false

        static func decodePosition(_ value: Any?) -> ReadingPosition? {
            guard let object = value as? [String: Any], JSONSerialization.isValidJSONObject(object),
                  let data = try? JSONSerialization.data(withJSONObject: object) else { return nil }
            return try? JSONDecoder().decode(ReadingPosition.self, from: data)
        }

        func userContentController(
            _ userContentController: WKUserContentController,
            didReceive message: WKScriptMessage
        ) {
            guard !isLoading, loadID != nil else { return }
            if let body = message.body as? [String: Any],
               let position = Self.decodePosition(body["position"]) {
                savedPosition = position
                onPositionChange?(position)
                return
            }
            guard message.name == Self.selectionMessageName,
                  let scope = selectionScope,
                  let payload = message.body as? [String: Any],
                  let text = payload["text"] as? String,
                  let context = payload["context"] as? String,
                  let rangeLocation = payload["rangeLocation"] as? Int,
                  let rangeLength = payload["rangeLength"] as? Int,
                  !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                return
            }

            let isTranslationRegion = payload["translationRegion"] as? Bool ?? false
            let side: ReaderTextSide = isTranslationRegion ? .translation : defaultSelectionSide
            onSelection?(
                ReaderTextSelection(
                    scope: scope,
                    paragraphID: 0,
                    side: side,
                    text: text,
                    context: context,
                    rangeLocation: rangeLocation,
                    rangeLength: rangeLength,
                    locator: payload["locator"] as? String
                )
            )
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation?) {
            guard let loadID, activeNavigation === navigation else { return }
            activeNavigation = nil
            isLoading = false
            applyAnnotations(in: webView)
            if let position = savedPosition, let data = try? JSONEncoder().encode(position),
               let object = try? JSONSerialization.jsonObject(with: data) {
                webView.callAsyncJavaScript(
                    "await window.MathJax?.startup?.promise; window.paperBridge?.restore(position);",
                    arguments: ["position": object], in: nil, in: .page
                ) { [weak self, weak webView] _ in
                    guard let self, let webView, self.loadID == loadID else { return }
                    self.navigateIfNeeded(in: webView)
                }
            } else {
                navigateIfNeeded(in: webView)
            }
        }

        func navigateIfNeeded(in webView: WKWebView) {
            guard !isLoading, let loadID, let request = navigationRequest, request.id != lastNavigationID,
                  request.annotation.resolvedScope == selectionScope,
                  request.annotation.locator?.hasPrefix("web:") == true else { return }
            lastNavigationID = request.id
            let object = annotationObject(request.annotation)
            webView.callAsyncJavaScript(
                "await window.MathJax?.startup?.promise; return window.paperBridge?.navigate(entry) ?? false;",
                arguments: ["entry": object], in: nil, in: .page
            ) { [weak self] result in
                guard let self, self.loadID == loadID, self.navigationRequest?.id == request.id else { return }
                if case .success(let value) = result, value as? Bool == true { return }
                self.onNavigationFailure?()
            }
        }

        private func annotationObject(_ annotation: PaperAnnotation) -> [String: Any] {
            ["quote": annotation.quote, "context": annotation.context as Any? ?? NSNull(),
             "locator": annotation.locator as Any? ?? NSNull(), "side": annotation.side.rawValue,
             "rangeLocation": annotation.rangeLocation, "rangeLength": annotation.rangeLength,
             "highlight": annotation.highlightColor?.rawValue as Any? ?? NSNull(), "hasNote": !annotation.note.isEmpty]
        }

        func applyAnnotations(in webView: WKWebView) {
            let visibleAnnotations = annotations.filter {
                $0.highlightColor != nil ||
                    !$0.note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            }
            webView.callAsyncJavaScript(
                """
                window.paperBridge?.setDefaultSide(side);
                await window.MathJax?.startup?.promise;
                window.paperBridge?.applyAnnotations(entries);
                """,
                arguments: ["entries": visibleAnnotations.map(annotationObject), "side": defaultSelectionSide.rawValue],
                in: nil, in: .page
            ) { _ in }
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            guard navigationAction.navigationType == .linkActivated,
                  let url = navigationAction.request.url else {
                decisionHandler(.allow)
                return
            }

            if url.isFileURL,
               let allowedRoot,
               url.standardizedFileURL.path.hasPrefix(allowedRoot.path + "/") {
                if url.pathExtension.lowercased() == "pdf" {
                    NSWorkspace.shared.open(url)
                    decisionHandler(.cancel)
                } else {
                    decisionHandler(.allow)
                }
                return
            }

            if ["https", "http", "mailto"].contains(url.scheme?.lowercased() ?? "") {
                NSWorkspace.shared.open(url)
            }
            decisionHandler(.cancel)
        }
    }
}
