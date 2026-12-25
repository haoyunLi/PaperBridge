import Foundation

private final class SyntheticKeyStore: APIKeyStoring {
    func read() throws -> String? { "synthetic-test-key" }
    func save(_ value: String) throws {}
    func delete() throws {}
}

// Every request, including model discovery, terminates here. Never use a real paper or model.
private final class LookupProtocol: URLProtocol {
    struct Response {
        var text = "词义"
        var delay: TimeInterval = 0
    }
    static let lock = NSLock()
    static var response = Response()
    static var prompts: [String] = []
    private var pending: DispatchWorkItem?

    static func reply(_ value: String, delay: TimeInterval = 0) {
        lock.withLock { response = Response(text: value, delay: delay) }
    }
    static var requests: [String] { lock.withLock { prompts } }
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() { pending?.cancel() }

    override func startLoading() {
        var body = request.httpBody ?? Data()
        if body.isEmpty, let stream = request.httpBodyStream {
            stream.open()
            defer { stream.close() }
            var buffer = [UInt8](repeating: 0, count: 4096)
            while stream.hasBytesAvailable {
                let count = stream.read(&buffer, maxLength: buffer.count)
                guard count > 0 else { break }
                body.append(contentsOf: buffer.prefix(count))
            }
        }
        let object = (try? JSONSerialization.jsonObject(with: body)) as? [String: Any]
        let prompt = (object?["prompt"] ?? object?["input"]) as? String
        let reply = Self.lock.withLock {
            if let prompt { Self.prompts.append(prompt) }
            return Self.response
        }
        let payload: [String: Any]
        switch request.url!.path {
        case "/api/tags":
            payload = ["models": [["name": "translategemma:4b"]]]
        case "/api/generate":
            payload = ["response": reply.text, "done": true, "done_reason": "stop"]
        case "/v1/responses":
            payload = ["status": "completed", "output": [["type": "message", "role": "assistant",
                "content": [["type": "output_text", "text": reply.text]]]]]
        default: fatalError("Unexpected quick lookup request")
        }
        let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
        let data = try! JSONSerialization.data(withJSONObject: payload)
        let work = DispatchWorkItem { [weak self] in
            guard let self else { return }
            self.client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            self.client?.urlProtocol(self, didLoad: data)
            self.client?.urlProtocolDidFinishLoading(self)
        }
        pending = work
        DispatchQueue.global().asyncAfter(deadline: .now() + (prompt == nil ? 0 : reply.delay), execute: work)
    }
}

@main
@MainActor
struct SelectionLookupRegression {
    static func wait(_ predicate: () -> Bool) async throws {
        for _ in 0..<400 {
            if predicate() { return }
            try await Task.sleep(for: .milliseconds(10))
        }
        fatalError("Lookup did not reach the expected state")
    }

    static func main() async throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent("lookup-" + UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: root) }
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [LookupProtocol.self]
        let session = URLSession(configuration: config)
        let store = WorkspaceStore(rootURL: root)
        defer { store.flush() }
        let vm = PaperReaderViewModel(workspaceStore: store, ollamaClient: OllamaClient(session: session),
            openAIClient: OpenAIClient(session: session), apiKeyStore: SyntheticKeyStore())
        let text = "A financial bank. " + String(repeating: "中👩🏽‍🔬e\u{301}", count: 450) + " A river bank."
        vm.applyLoadedPaper(PaperDocument(name: "Synthetic", checksum: "selection-only", cleanedText: text,
            paragraphs: [text], excludedReferenceParagraphs: [], referenceSectionTitle: nil))
        let last = (text as NSString).range(of: "bank", options: .backwards)
        let selected = ReaderTextSelection(paragraphID: 1, side: .original, text: "bank", context: text,
            rangeLocation: last.location, rangeLength: last.length)
        vm.captureTextSelection(selected)
        precondition(LookupProtocol.requests.isEmpty)
        vm.translateTextSelection()
        try await wait { !vm.isSelectionLookupBusy }
        let first = LookupProtocol.requests.last!
        precondition(first.contains("river bank") && !first.contains("financial") && !first.contains("\u{FFFD}"))
        precondition(first.contains("<<<PAPERBRIDGE_SELECTION_TRANSLATE_ONLY>>>\nbank\n<<<END_PAPERBRIDGE_SELECTION>>>"))
        precondition(vm.selectionTranslation == "词义")
        vm.explanationLanguage = .french
        vm.translateTextSelection()
        precondition(vm.selectionTranslation == "词义" && LookupProtocol.requests.count == 1 && !vm.isSelectionLookupBusy)
        LookupProtocol.reply("Un bord de rivière.")
        vm.explainTextSelection()
        try await wait { !vm.isSelectionLookupBusy }
        precondition(LookupProtocol.requests.last!.contains("river bank") && !LookupProtocol.requests.last!.contains("financial"))
        precondition(vm.saveSelectedTerm(translation: "河岸"))
        vm.captureTextSelection(selected)
        precondition(vm.selectionTranslation.isEmpty && vm.selectionExplanation == "Un bord de rivière.")
        LookupProtocol.reply("河岸")
        vm.translateTextSelection()
        try await wait { !vm.isSelectionLookupBusy }
        precondition(vm.selectionTranslation == "河岸" && LookupProtocol.requests.count == 3)
        vm.explanationLanguage = .japanese
        LookupProtocol.reply("Stale explanation", delay: 0.15)
        vm.explainTextSelection()
        try await wait { LookupProtocol.requests.count == 4 }
        vm.explanationLanguage = .french
        try await wait { !vm.isSelectionLookupBusy }
        precondition(vm.selectionExplanation == "Un bord de rivière." && vm.selectionTranslation == "河岸")

        let scopes: [(TextSelectionScope, ReaderTextSide)] = [
            (.paper, .original), (.paper, .translation), (.reader, .original), (.reader, .translation),
            (.summarySource, .original), (.summaryTarget, .translation), (.fullTranslation, .translation)
        ]
        for (index, pair) in scopes.enumerated() {
            let (scope, side) = pair
            vm.workspaceMode = scope.workspaceMode
            let quote = side == .original ? "bank" : "河岸"
            let answer = side == .original ? "河岸" : "bank"
            let selection = ReaderTextSelection(scope: scope, paragraphID: scope == .reader ? 1 : 0,
                side: side, text: quote, context: quote, rangeLocation: 0, rangeLength: quote.utf16.count)
            let before = LookupProtocol.requests.count
            vm.captureTextSelection(selection)
            vm.applyHighlight(.amber)
            vm.saveSelectionNote("Note \(index)")
            vm.removeSelectionHighlight()
            precondition(vm.activeSelectionAnnotation?.note == "Note \(index)" && vm.activeSelectionAnnotation?.highlightColor == nil)
            precondition(LookupProtocol.requests.count == before)
            LookupProtocol.reply(answer)
            vm.translateTextSelection()
            try await wait { !vm.isSelectionLookupBusy }
            let direction = side == .original ? "English into Simplified Chinese" : "Simplified Chinese into English"
            precondition(LookupProtocol.requests.last!.contains(direction) && vm.selectionTranslation == answer)
            LookupProtocol.reply("Explanation \(index)")
            vm.explainTextSelection()
            try await wait { !vm.isSelectionLookupBusy }
            vm.clearTextSelection()
            vm.captureTextSelection(selection)
            precondition(vm.selectionExplanation == "Explanation \(index)" && vm.selectionTranslation == answer)
            precondition(LookupProtocol.requests.count == before + 2)
        }
        let ambiguous = PaperAnnotation(paragraphID: 0, side: .translation, quote: "词", rangeLocation: 100,
            rangeLength: 1, scope: .summaryTarget, context: "词和词", note: "Keep both")
        let previous = vm.activeTextSelection
        vm.activateAnnotation(ambiguous)
        precondition(vm.selectionLookupError != nil && vm.activeTextSelection == previous)
        let anchors = [PDFTextAnchor(pageIndex: 0, location: 80, length: 3, quote: "end"),
                       PDFTextAnchor(pageIndex: 1, location: 0, length: 5, quote: "start")]
        let pages = ReaderTextSelection(scope: .paper, paragraphID: 0, side: .original, text: "end start",
            context: "end start", rangeLocation: 80, rangeLength: 3, locator: "pdf-page-0", pdfAnchors: anchors)
        vm.captureTextSelection(pages)
        vm.saveSelectionNote("Across two pages")
        let saved = vm.activeSelectionAnnotation!
        vm.clearTextSelection()
        vm.activateAnnotation(saved)
        precondition(vm.activeSelectionAnnotation?.id == saved.id && vm.noteText(for: pages) == "Across two pages")
        vm.workspaceMode = .reader
        func sample(_ context: String) -> ReaderTextSelection {
            ReaderTextSelection(paragraphID: 1, side: .original, text: "Name", context: context, rangeLocation: 0, rangeLength: 4)
        }
        vm.captureTextSelection(sample("Name A"))
        LookupProtocol.reply("Obsolete", delay: 0.1)
        let before = LookupProtocol.requests.count
        vm.explainTextSelection()
        try await wait { LookupProtocol.requests.count > before }
        vm.captureTextSelection(sample("Name B"))
        precondition(!vm.isSelectionLookupBusy && vm.selectionExplanation.isEmpty)
        LookupProtocol.reply(String(repeating: "Too much context. ", count: 10))
        vm.translateTextSelection()
        try await wait { !vm.isSelectionLookupBusy }
        precondition(vm.selectionTranslation.isEmpty && vm.selectionLookupError != nil)
        precondition(LookupProtocol.requests.count == before + 3)
        precondition(!LookupProtocol.requests.last!.contains("Name B"))
        LookupProtocol.reply("Name B")
        vm.translateTextSelection()
        try await wait { !vm.isSelectionLookupBusy }
        precondition(vm.selectionTranslation.isEmpty && vm.selectionLookupError != nil)
        precondition(LookupProtocol.requests.count == before + 5, "Even a short context echo must be rejected")
        vm.settings.aiProvider = .openAI
        vm.settings.openAIQuickLookupModel = "synthetic"
        vm.isOpenAIOptInConfirmed = true
        LookupProtocol.reply(String(repeating: "Too much context. ", count: 10))
        vm.captureTextSelection(sample("Name C"))
        vm.translateTextSelection()
        try await wait { !vm.isSelectionLookupBusy }
        precondition(vm.selectionTranslation.isEmpty && vm.selectionLookupError != nil)
        precondition(LookupProtocol.requests.count == before + 6, "Cloud lookup retried without permission")
        print("Selection lookup passed for 7 scope/side pairs, Unicode offsets, cache, stale responses and retry limits.")
    }
}
