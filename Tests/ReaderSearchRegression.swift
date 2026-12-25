import AppKit
import Foundation

@main
@MainActor
struct ReaderSearchRegression {
    static func main() async throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent("paperbridge-find-\(UUID().uuidString)")
        let store = WorkspaceStore(rootURL: root)
        defer {
            store.flush()
            try? FileManager.default.removeItem(at: root)
        }
        let model = PaperReaderViewModel(workspaceStore: store)
        let paragraphs = [
            ParagraphResult(id: 1, original: "Café observations.", translation: "观察结果。", status: .ok),
            ParagraphResult(id: 2, original: "Unrelated result."),
            ParagraphResult(id: 3, original: "Café observations.", translation: "证据和阈值。", status: .ok)
        ]
        let segments = [
            PaperMarkdownSegment(id: 1, kind: .paragraph, source: paragraphs[0].original,
                                 analysisText: paragraphs[0].original, paragraphID: 1, isReference: false),
            PaperMarkdownSegment(id: 2, kind: .image, source: "![Plot](plot.png)",
                                 analysisText: nil, paragraphID: nil, isReference: false),
            PaperMarkdownSegment(id: 3, kind: .paragraph, source: paragraphs[1].original,
                                 analysisText: paragraphs[1].original, paragraphID: 2, isReference: false),
            PaperMarkdownSegment(id: 4, kind: .paragraph, source: paragraphs[2].original,
                                 analysisText: paragraphs[2].original, paragraphID: 3, isReference: false)
        ]
        model.loadedPaper = PaperDocument(name: "Search fixture", checksum: "reader-search",
                                         cleanedText: paragraphs.map(\.original).joined(separator: "\n\n"),
                                         paragraphs: paragraphs.map(\.original), excludedReferenceParagraphs: [],
                                         referenceSectionTitle: nil, markdownSegments: segments)
        model.paragraphResults = paragraphs
        model.readingPositions["reader"] = ReadingPosition(readerItemID: "resource-2")
        let fullFlow = ["paragraph-1", "resource-2", "paragraph-2", "paragraph-3"]
        precondition(model.visibleReaderItems.map(\.id) == fullFlow)
        model.displayMode = .translationOnly
        model.paragraphSearchText = "  CAFE\u{301}  \n"
        try await settle(model)
        precondition(model.visibleReaderItems.map(\.id) == ["paragraph-1", "paragraph-3"])
        precondition(model.readerDisplayMode(for: paragraphs[0]) == .bilingual && model.displayMode == .translationOnly)
        precondition(model.currentReaderMatch?.paragraphID == 1)
        model.moveReaderMatch(backward: true)
        precondition(model.currentReaderMatch?.paragraphID == 3)
        model.moveReaderMatch()
        precondition(model.currentReaderMatch?.index == 0)
        model.showReaderMatchInContext(paragraphs[1])
        precondition(model.navigationRequest == nil, "A stale non-match triggered navigation")
        model.showReaderMatchInContext(paragraphs[2])
        precondition(model.displayMode == .bilingual, "The original hit was hidden by translation-only mode")
        precondition(model.navigationRequest?.paragraphID == 3, "Opening a scrolled result followed the keyboard cursor")
        precondition(model.readerSearchQuery.isEmpty && model.visibleReaderItems.map(\.id) == fullFlow)
        precondition(model.readingPositions["reader"]?.readerItemID == "paragraph-3")
        model.goBackInReading()
        try await settle(model)
        precondition(model.currentReaderMatch?.paragraphID == 3)
        precondition(model.displayMode == .translationOnly, "Back did not restore the original language preference")
        precondition(model.readingPositions["reader"]?.readerItemID == "resource-2")
        model.goForwardInReading()
        precondition(model.currentReaderMatch == nil && model.readerSearchQuery.isEmpty)

        model.displayMode = .sourceOnly
        model.paragraphSearchText = "阈值"
        try await settle(model)
        precondition(model.visibleReaderItems.map(\.id) == ["paragraph-3"])
        precondition(model.readerDisplayMode(for: paragraphs[2]) == .bilingual && model.displayMode == .sourceOnly)
        model.showReaderMatchInContext(paragraphs[2])
        precondition(model.displayMode == .bilingual, "The Chinese hit disappeared after opening its context")
        model.goBackInReading()
        try await settle(model)
        precondition(model.displayMode == .sourceOnly && model.readerSearchQuery == "阈值")
        model.paragraphResults[1].translation = "阈值"
        model.paragraphResults[1].status = .ok
        try await settle(model)
        precondition(model.visibleReaderItems.map(\.id) == ["paragraph-2", "paragraph-3"])
        model.paragraphResults[1].status = .failed
        try await settle(model)
        precondition(model.visibleReaderItems.map(\.id) == ["paragraph-3"])
        model.paragraphSearchText = "not present"
        try await settle(model)
        model.moveReaderMatch()
        precondition(model.currentReaderMatch == nil && model.visibleReaderItems.isEmpty)
        model.paragraphSearchText = "   \n"
        precondition(model.visibleReaderItems.map(\.id) == fullFlow)
        precondition(model.readerDisplayMode(for: paragraphs[2]) == .sourceOnly)
        model.paragraphResults[1] = ParagraphResult(id: 2, original: "Replacement")
        precondition(model.visibleReaderItems[2] == .paragraph(model.paragraphResults[1]))
        model.loadedPaper = nil
        precondition(model.visibleReaderItems.count == 3, "Old document resources survived a paper change")

        let source = "📄 CAFE\u{301} / café / 证据"
        let styled = NSMutableAttributedString(string: source)
        SelectableAcademicText.emphasizeMatches(in: styled, query: "café")
        precondition(styled.string == source)
        var ranges: [NSRange] = []
        styled.enumerateAttribute(.underlineStyle, in: NSRange(location: 0, length: styled.length)) { value, range, _ in
            if value != nil { ranges.append(range) }
        }
        precondition(ranges.map { (source as NSString).substring(with: $0) } == ["CAFE\u{301}", "café"])

        try await verifyResourceLinks(model)
        model.loadedPaper = nil
        let longPaper = makeLongPaper()
        model.paragraphResults = longPaper
        for query in ["Threshold", "signal", "阈值", "threshold", "nothing"] { model.paragraphSearchText = query }
        try await settle(model)
        precondition(model.visibleReaderItems.isEmpty)
        model.paragraphSearchText = "signal"
        model.paragraphSearchText = ""
        try await Task.sleep(for: .milliseconds(50))
        precondition(model.currentReaderMatch == nil && model.visibleReaderItems.count == longPaper.count)
        print("Reader search passed: multilingual text, duplicate paragraphs, navigation, history, display, cache, cancellation.")
        if CommandLine.arguments.contains("--benchmark") { try await benchmark(model) }
    }

    static func verifyResourceLinks(_ model: PaperReaderViewModel) async throws {
        let source = #"""
        Compare Fig. 2a, Table S1 and Eq. (3) with the reference.

        ![](plot.png)

        Figure 2. Response to light.

        Table S1: Counts.

        <table><tr><td>5</td></tr></table>

        $$ x+y=z \tag{3} $$

        再看图2、表S1和公式（3）。
        """#
        let parsed = AcademicMarkdownProcessor.assignParagraphs(in: AcademicMarkdownProcessor.parse(source))
        let index = ReaderResourceIndex(segments: parsed.segments)
        let links = index.links(in: parsed.paragraphs.first!)
        precondition(links.map(\.label) == ["Figure 2", "Table S1", "Equation 3"], "Explicit source labels are missing")
        precondition(links == index.links(in: parsed.paragraphs.last!), "Chinese references disagree")
        precondition(index.links(in: "Figure 2.1, ref. 2, Table S10, Equation 30, Fig. 20, Table 1 and (3)").isEmpty)
        precondition(index.links(in: "Fig. 2 and Figure 2").count == 1)
        for extra in ["![Figure 2](other.png)", "![Figure 2](other.png)\n\nFigure 7: conflict."] {
            let duplicate = AcademicMarkdownProcessor.assignParagraphs(in: AcademicMarkdownProcessor.parse(source + "\n\n" + extra))
            let ambiguous = ReaderResourceIndex(segments: duplicate.segments)
            precondition(ambiguous.links(in: "See Figure 2 and Fig. 7").isEmpty, "Guessed an ambiguous figure")
        }
        let paper = PaperDocument(name: "Evidence", checksum: "references", cleanedText: source,
                                  paragraphs: parsed.paragraphs, excludedReferenceParagraphs: [], referenceSectionTitle: nil,
                                  sourceMarkdown: source, markdownSegments: parsed.segments)
        precondition(model.applyLoadedPaper(paper))
        model.workspaceMode = .reader
        model.displayMode = .sourceOnly
        let paragraph = model.paragraphResults.first!
        let selection = ReaderTextSelection(paragraphID: paragraph.id, side: .original, text: "Compare",
                                            context: paragraph.original, rangeLocation: 0, rangeLength: 7)
        model.captureTextSelection(selection)
        model.showResource(links[0], from: paragraph)
        let target = "resource-\(links[0].id)"
        precondition(model.readingPositions["reader"]?.readerItemID == target)
        precondition(model.visibleReaderItems.contains { $0.id == target })
        model.goBackInReading()
        precondition(model.readingPositions["reader"]?.readerItemID == "paragraph-1")
        precondition(model.activeTextSelection == selection)
        model.goForwardInReading()
        precondition(model.readingPositions["reader"]?.readerItemID == target)
        model.paragraphSearchText = "2"
        try await settle(model)
        model.moveReaderMatch()
        model.showResource(links[2], from: paragraph)
        precondition(model.readerSearchQuery.isEmpty)
        model.goBackInReading()
        try await settle(model)
        precondition(model.currentReaderMatch?.paragraphID == 1 && model.readerSearchQuery == "2" && model.displayMode == .sourceOnly)
        model.paragraphSearchText = ""
        model.loadedPaper = nil
        precondition(model.resourceIndex.links(in: source).isEmpty)
        print("Source links passed: captions, equations, Unicode, duplicates, search, selection, Back and Forward.")
    }

    static func settle(_ model: PaperReaderViewModel) async throws {
        let deadline = ContinuousClock.now + .seconds(5)
        while model.isFindingParagraphs {
            precondition(ContinuousClock.now < deadline, "Reader search did not finish")
            try await Task.sleep(for: .milliseconds(1))
        }
    }

    static func makeLongPaper() -> [ParagraphResult] {
        let paragraph = String(repeating: "To test this hypothesis, we sampled the cortical region and estimated the change in its normalized signal. ", count: 3)
        let translation = String(repeating: "为了检验这一假设，我们对皮层区域进行了采样，并估计了其归一化信号的变化。", count: 3)
        return (1...2000).map { id in
            ParagraphResult(id: id, original: "\(id) " + paragraph + (id % 20 == 0 ? "Threshold" : ""),
                            translation: translation + (id % 20 == 0 ? "阈值" : ""), status: .ok)
        }
    }

    static func benchmark(_ model: PaperReaderViewModel) async throws {
        for query in ["threshold", "阈值"] {
            let start = ContinuousClock.now
            model.paragraphSearchText = query
            let submitted = ContinuousClock.now
            try await settle(model)
            let ready = ContinuousClock.now
            let expected = model.visibleReaderItems
            precondition(expected.count == 100)
            let cached = ContinuousClock.now
            for _ in 0..<20 { precondition(model.visibleReaderItems.count == expected.count) }
            let rescanned = ContinuousClock.now
            for _ in 0..<20 {
                let legacy = model.paragraphResults.filter {
                    $0.original.localizedCaseInsensitiveContains(query) || $0.translation.localizedCaseInsensitiveContains(query)
                }.map(ReaderFlowItem.paragraph)
                precondition(legacy.count == expected.count)
            }
            let end = ContinuousClock.now
            print("\(query), 2000 bilingual paragraphs, 100 hits. Submit \(submitted - start), first result \(ready - start).")
            print("20 subsequent model reads: cached \(rescanned - cached), full scans \(end - rescanned).")
        }
    }
}
