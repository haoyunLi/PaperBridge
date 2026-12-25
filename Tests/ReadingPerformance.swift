import Foundation
@main
struct ReadingPerformance {
    @MainActor static func main() {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent("reading-benchmark-" + UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: root) }
        let model = PaperReaderViewModel(workspaceStore: WorkspaceStore(rootURL: root))
        let paragraphs = (0..<1200).map { i in
            i % 100 == 0 ? "\(i / 100 + 1) Methods" :
                "We compared reading conditions in group \(i), including a selection of texts in two languages. " +
                "Each participant read the full passage and returned to the previous section using a saved bookmark."
        }
        let paper = PaperDocument(name: "Synthetic paper", checksum: "outline-fixture",
            cleanedText: paragraphs.joined(separator: "\n\n"), paragraphs: paragraphs,
            excludedReferenceParagraphs: [], referenceSectionTitle: nil)
        var sink = 0
        func measure(_ name: String, repeats: Int, body: () -> Int) {
            var times = [Double]()
            for _ in 0..<5 {
                let start = DispatchTime.now().uptimeNanoseconds
                for _ in 0..<repeats { sink += body() }
                times.append(Double(DispatchTime.now().uptimeNanoseconds - start) / 1_000_000)
            }
            print("\(name) x\(repeats) median \(String(format: "%.4f", times.sorted()[2])) ms")
        }
        model.applyLoadedPaper(paper)
        model.flushPendingSaves()
        precondition(model.documentSections.count == 12)
        measure("Rebuild paper analysis", repeats: 1) {
            model.loadedPaper = paper
            return model.paperSections.count + model.readingGuide.count + model.qualityIssues.count
        }
        measure("Read outline", repeats: 5) { model.documentSections.count }
        for mode in [ReaderDisplayMode.sourceOnly, .bilingual] {
            model.displayMode = mode
            model.flushPendingSaves()
            measure("Preview \(mode.rawValue)", repeats: 20) { model.previewMarkdown.utf8.count }
        }
        print("1200 paragraphs, check \(sink)")
        model.flushPendingSaves()
    }
}
