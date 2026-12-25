import Foundation

@main
struct CompareLocalTranslation {
    struct Article: Decodable {
        struct Paragraph: Decodable { let id: Int; let text: String }
        let blocks: [Paragraph]
    }

    @MainActor
    static func waitForTranslation(_ model: PaperReaderViewModel) async throws {
        let deadline = Date().addingTimeInterval(900)
        while model.isBusy {
            guard Date() < deadline else { throw CocoaError(.userCancelled) }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        if let error = model.errorMessage {
            throw NSError(domain: "MacLocalTranslation", code: 1, userInfo: [NSLocalizedDescriptionKey: error])
        }
    }

    @MainActor
    static func compareJournal(_ model: PaperReaderViewModel, sourceURL: URL, outputURL: URL) async throws {
        let source = try String(contentsOf: sourceURL, encoding: .utf8)
        let article = AcademicMarkdownProcessor.assignParagraphs(in: AcademicMarkdownProcessor.parse(source))
        model.applyLoadedPaper(PaperDocument(name: "Tabbed", checksum: Hashing.sha256(source),
            cleanedText: article.paragraphs.joined(separator: "\n\n"), paragraphs: article.paragraphs,
            excludedReferenceParagraphs: [], referenceSectionTitle: nil, sourceMarkdown: source,
            markdownSegments: article.segments))
        model.settings.maxParagraphChars = 1800
        let prefixes = ["Authors of papers retain copyright", "Strings in the data section",
                        "**from** tabbed.reading", "## Iterative Reading"]
        let selected = try prefixes.map { prefix in
            guard let block = model.paragraphResults.first(where: { $0.sourceMarkdown?.hasPrefix(prefix) == true }) else {
                throw NSError(domain: "MacLocalTranslation", code: 2, userInfo: [NSLocalizedDescriptionKey: prefix])
            }
            return block.id
        }
        model.translatePaper(paragraphIDs: selected)
        try await waitForTranslation(model)
        let records = try selected.map { id -> [String: Any] in
            guard let block = model.paragraphResults.first(where: { $0.id == id }) else { throw CocoaError(.fileReadCorruptFile) }
            return ["source": block.sourceMarkdown ?? block.original, "translation": block.translationMarkdown ?? block.translation,
                    "chunks": block.chunkCount, "status": block.status.rawValue, "error": block.errorMessage ?? ""]
        }
        try JSONSerialization.data(withJSONObject: records, options: [.prettyPrinted, .sortedKeys]).write(to: outputURL, options: .atomic)
    }

    struct WordSample: Decodable {
        let word: String
        let sentence: String
        let translations: [String]
    }

    @MainActor
    static func compareSelectedWords(_ model: PaperReaderViewModel, sourceURL: URL, outputURL: URL, reverse: Bool) async throws {
        let samples = try JSONDecoder().decode([WordSample].self, from: Data(contentsOf: sourceURL))
        let text = samples.map(\.sentence).joined(separator: " ")
        model.applyLoadedPaper(PaperDocument(name: "Pasted Text", checksum: Hashing.sha256(text),
            cleanedText: text, paragraphs: [text], excludedReferenceParagraphs: [], referenceSectionTitle: nil))
        model.settings = AppSettings()
        model.settings.ollamaBaseURL = "http://127.0.0.1:11491"
        if reverse {
            model.settings.sourceLanguage = .simplifiedChinese
            model.settings.targetLanguage = .english
        }
        var records: [[String: Any]] = []
        for sample in samples {
            let paragraph = text as NSString
            let sentence = paragraph.range(of: sample.sentence)
            guard sentence.location != NSNotFound else { throw CocoaError(.fileReadCorruptFile) }
            let word = paragraph.range(of: sample.word, options: [], range: sentence)
            guard word.location != NSNotFound else { throw CocoaError(.fileReadCorruptFile) }
            model.captureTextSelection(ReaderTextSelection(paragraphID: 1, side: .original, text: sample.word,
                context: text, rangeLocation: word.location, rangeLength: word.length))
            model.translateTextSelection()
            let deadline = Date().addingTimeInterval(180)
            while model.isSelectionLookupBusy {
                guard Date() < deadline else { throw CocoaError(.userCancelled) }
                try await Task.sleep(nanoseconds: 100_000_000)
            }
            let translation = model.selectionTranslation.trimmingCharacters(in: .whitespacesAndNewlines)
            records.append(["word": sample.word, "sentence": sample.sentence, "rangeLocation": word.location,
                "translation": translation, "expectedMeaning": sample.translations.contains { $0.caseInsensitiveCompare(translation) == .orderedSame },
                "error": model.selectionLookupError ?? ""])
        }
        try JSONSerialization.data(withJSONObject: records, options: [.prettyPrinted, .sortedKeys]).write(to: outputURL, options: .atomic)
    }

    @MainActor
    static func compareParallelLookup(_ model: PaperReaderViewModel, sourceURL: URL, outputURL: URL) async throws {
        let paragraphs = try JSONDecoder().decode([String].self, from: Data(contentsOf: sourceURL))
        guard paragraphs.count == 6 else { throw CocoaError(.fileReadCorruptFile) }
        let text = paragraphs.joined(separator: "\n\n")
        model.applyLoadedPaper(PaperDocument(name: "Pasted Text", checksum: Hashing.sha256(text),
            cleanedText: text, paragraphs: paragraphs, excludedReferenceParagraphs: [], referenceSectionTitle: nil))
        model.settings = AppSettings()
        model.settings.ollamaBaseURL = "http://127.0.0.1:11491"
        model.translatePaper()
        let deadline = Date().addingTimeInterval(900)
        while model.isBusy && !model.isTranslatingParagraphs {
            guard Date() < deadline else { throw CocoaError(.userCancelled) }
            try await Task.sleep(nanoseconds: 20_000_000)
        }
        let sentence = paragraphs[3]
        let range = (sentence as NSString).range(of: "current")
        guard range.location != NSNotFound, model.isTranslatingParagraphs else { throw CocoaError(.fileReadCorruptFile) }
        model.captureTextSelection(ReaderTextSelection(paragraphID: 4, side: .original, text: "current",
            context: sentence, rangeLocation: range.location, rangeLength: range.length))
        guard model.canLookupSelection else { throw CocoaError(.userCancelled) }
        model.translateTextSelection()
        guard model.isSelectionLookupBusy else { throw CocoaError(.userCancelled) }
        model.cancelSelectionLookup()
        let survived = model.isTranslatingParagraphs && !model.isSelectionLookupBusy
        model.translateTextSelection()
        while model.isSelectionLookupBusy {
            guard Date() < deadline else { throw CocoaError(.userCancelled) }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        let result = model.selectionTranslation.trimmingCharacters(in: .whitespacesAndNewlines)
        let parallel = model.isTranslatingParagraphs
        model.translateTextSelection()
        let cached = !model.isSelectionLookupBusy && model.selectionLookupStatus == "Using cached quick lookup."
        try await waitForTranslation(model)
        let translated = model.paragraphResults.filter { $0.status == .ok && !$0.translation.isEmpty }.map { $0.translation }
        let report: [String: Any] = ["translation": result, "cancelKeptPaperRunning": survived,
            "parallel": parallel, "cached": cached, "paragraphs": translated]
        try JSONSerialization.data(withJSONObject: report, options: [.prettyPrinted, .sortedKeys]).write(to: outputURL, options: .atomic)
        guard survived, cached, !result.isEmpty, translated.count == paragraphs.count else { throw CocoaError(.fileReadCorruptFile) }
    }

    @MainActor
    static func compareParagraphReuse(_ model: PaperReaderViewModel, outputURL: URL) async throws {
        let text = "Researchers used an analytical balance to measure the mass of the dried sample. The result was twelve grams."
        model.applyLoadedPaper(PaperDocument(name: "Pasted Text", checksum: Hashing.sha256(text),
            cleanedText: text, paragraphs: [text], excludedReferenceParagraphs: [], referenceSectionTitle: nil))
        model.settings = AppSettings()
        model.settings.ollamaBaseURL = "http://127.0.0.1:11491"
        var results: [[String: String]] = []
        for action in ["first", "repeat", "save term", "remove term"] {
            if action == "save term" {
                let range = (text as NSString).range(of: "mass")
                model.captureTextSelection(ReaderTextSelection(paragraphID: 1, side: .original, text: "mass",
                    context: text, rangeLocation: range.location, rangeLength: range.length))
                guard model.saveSelectedTerm(translation: "质量") else { throw CocoaError(.fileWriteUnknown) }
            } else if action == "remove term" {
                guard let term = model.glossary.first else { throw CocoaError(.fileReadUnknown) }
                model.removeTerm(term)
            }
            model.retryTranslation(for: 1)
            try await waitForTranslation(model)
            guard let block = model.paragraphResults.first, block.status == .ok, !block.translation.isEmpty else {
                throw CocoaError(.fileReadUnknown)
            }
            results.append(["action": action, "translation": block.translation])
        }
        try JSONSerialization.data(withJSONObject: results, options: [.prettyPrinted]).write(to: outputURL, options: .atomic)
    }

    @MainActor
    static func compareExplanationReuse(_ model: PaperReaderViewModel, outputURL: URL) async throws {
        let text = "At 300 K, the mean voltage was 1.25 V. The difference was not statistically significant (p = 0.08)."
        model.settings = AppSettings()
        model.settings.ollamaBaseURL = "http://127.0.0.1:11491"
        model.applyLoadedPaper(PaperDocument(name: "Pasted Text", checksum: Hashing.sha256(text),
            cleanedText: text, paragraphs: [text], excludedReferenceParagraphs: [], referenceSectionTitle: nil))
        model.selectParagraphForExplanation(1)
        let actions: [(String, ReaderLanguage)] = [
            ("first", .english), ("repeat", .english), ("change language", .simplifiedChinese), ("restore language", .english)
        ]
        var results: [[String: String]] = []
        for (action, language) in actions {
            model.explanationLanguage = language
            model.explainSelectedParagraph()
            try await waitForTranslation(model)
            guard !model.explanationText.isEmpty else { throw CocoaError(.fileReadUnknown) }
            results.append(["action": action, "language": language.displayName, "model": model.settings.activeExplainModel,
                "status": model.statusMessage, "explanation": model.explanationText])
        }
        try JSONSerialization.data(withJSONObject: results, options: [.prettyPrinted]).write(to: outputURL, options: .atomic)
    }

    @MainActor
    static func main() async throws {
        let arguments = CommandLine.arguments
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: root) }
        let model = PaperReaderViewModel(workspaceStore: WorkspaceStore(rootURL: root))
        if arguments.count == 4 && arguments[1] == "--parallel-lookup" {
            try await compareParallelLookup(model, sourceURL: URL(fileURLWithPath: arguments[2]), outputURL: URL(fileURLWithPath: arguments[3]))
            return
        }
        if arguments.count == 3 && arguments[1] == "--explanation-reuse" {
            try await compareExplanationReuse(model, outputURL: URL(fileURLWithPath: arguments[2]))
            return
        }
        if arguments.count == 3 && arguments[1] == "--paragraph-reuse" {
            try await compareParagraphReuse(model, outputURL: URL(fileURLWithPath: arguments[2]))
            return
        }
        if arguments.count == 4 && ["--selection-terms", "--selection-terms-reverse"].contains(arguments[1]) {
            try await compareSelectedWords(model, sourceURL: URL(fileURLWithPath: arguments[2]),
                outputURL: URL(fileURLWithPath: arguments[3]), reverse: arguments[1] == "--selection-terms-reverse")
            return
        }
        let article = try JSONDecoder().decode(Article.self, from: Data(contentsOf: URL(fileURLWithPath: arguments[1])))
        let selected = article.blocks.filter { (54...56).contains($0.id) }
        guard selected.map(\.id) == [54, 55, 56] else { throw CocoaError(.fileReadCorruptFile) }
        let text = selected.map(\.text)
        model.applyLoadedPaper(PaperDocument(name: "Good enough practices in scientific computing",
            checksum: Hashing.sha256(text.joined(separator: "\n\n")), cleanedText: text.joined(separator: "\n\n"),
            paragraphs: text, excludedReferenceParagraphs: [], referenceSectionTitle: nil))
        model.settings = AppSettings()
        model.settings.ollamaBaseURL = "http://127.0.0.1:11491"
        model.settings.maxParagraphChars = 500
        model.translatePaper()
        try await waitForTranslation(model)
        let paragraphs: [[String: Any]] = zip(selected, model.paragraphResults).map { item, result in
            ["articleID": item.id, "source": item.text, "chunks": result.chunkCount, "translation": result.translation,
             "status": result.status.rawValue, "error": result.errorMessage ?? ""]
        }
        model.generateConnectedTranslation()
        try await waitForTranslation(model)
        guard let draft = model.connectedTranslation else { throw CocoaError(.fileReadUnknown) }
        let output: [String: Any] = ["paragraphs": paragraphs, "connected": draft.text,
            "batches": draft.batchCount, "failedBatches": draft.failedBatchCount]
        let data = try JSONSerialization.data(withJSONObject: output, options: [.prettyPrinted, .sortedKeys])
        try data.write(to: URL(fileURLWithPath: arguments[2]), options: .atomic)
        if arguments.count == 5 {
            try await compareJournal(model, sourceURL: URL(fileURLWithPath: arguments[3]), outputURL: URL(fileURLWithPath: arguments[4]))
        }
    }
}
