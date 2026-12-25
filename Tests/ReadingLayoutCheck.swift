import AppKit
import SwiftUI
import WebKit

/// Renders fixtures using the real AppKit and SwiftUI controls, without opening a personal workspace.
@main @MainActor
struct ReadingLayoutCheck {
    static func main() async throws {
        _ = NSApplication.shared
        NSApp.setActivationPolicy(.prohibited)
        let output = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
        try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
        let root = FileManager.default.temporaryDirectory.appendingPathComponent("reader-layout-" + UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: root) }
        let model = PaperReaderViewModel(workspaceStore: WorkspaceStore(rootURL: root),
                                         minerUService: MinerUService(workspaceRoot: root.appendingPathComponent("MinerU")))
        let content = ContentView(viewModel: model)
        func render<V: View>(_ name: String, _ view: V, _ width: CGFloat, _ height: CGFloat, dark: Bool = false) async throws {
            let bounds = NSRect(x: 0, y: 0, width: width, height: height)
            // Native inspector controls live in an AppKit host that inherits the app appearance.
            NSApp.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
            let window = NSWindow(contentRect: bounds, styleMask: [.titled, .resizable], backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            window.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
            let host = NSHostingView(rootView: view.environment(\.colorScheme, dark ? .dark : .light)
                .frame(width: width, height: height))
            host.frame = bounds
            window.contentView = host
            window.setContentSize(bounds.size)
            host.layoutSubtreeIfNeeded()
            try await Task.sleep(for: .milliseconds(300))
            host.layoutSubtreeIfNeeded()
            // WebKit draws in a different process. AppKit cacheDisplay alone can capture
            // a blank rectangle even when the table is visible on screen.
            var tableCapture: (NSImage, NSRect)?
            if name == "table" {
                func embeddedWebView(_ view: NSView) -> WKWebView? {
                    if let web = view as? WKWebView { return web }
                    for child in view.subviews {
                        if let web = embeddedWebView(child) { return web }
                    }
                    return nil
                }
                guard let web = embeddedWebView(host) else { fatalError("Table did not mount") }
                for _ in 0..<100 {
                    let cells = try? await web.evaluateJavaScript("document.querySelectorAll('table tbody td').length") as? Int
                    if cells == 4 { break }
                    try await Task.sleep(for: .milliseconds(50))
                }
                let table = try await web.evaluateJavaScript("document.querySelector('table')?.innerText") as? String
                precondition(table?.contains("Sheltered") == true && table?.contains("−3.1 °C") == true, "Missing table content")
                let frame = web.convert(web.bounds, to: host)
                precondition(bounds.intersects(frame), "Table outside the reading viewport")
                let snapshot = try await web.takeSnapshot(configuration: nil)
                tableCapture = (snapshot, NSRect(x: frame.minX, y: host.isFlipped ? bounds.height - frame.maxY : frame.minY,
                                                  width: frame.width, height: frame.height))
            }
            guard let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(width), pixelsHigh: Int(height),
                bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0) else { fatalError() }
            host.cacheDisplay(in: bounds, to: bitmap)
            if let (snapshot, frame) = tableCapture, let context = NSGraphicsContext(bitmapImageRep: bitmap) {
                NSGraphicsContext.saveGraphicsState()
                NSGraphicsContext.current = context
                snapshot.draw(in: frame)
                NSGraphicsContext.restoreGraphicsState()
            }
            guard let png = bitmap.representation(using: .png, properties: [:]) else { fatalError() }
            precondition(png.count > 8000, "Empty rendering for \(name)")
            try png.write(to: output.appendingPathComponent(name + ".png"))
            print(name, host.bounds.size, png.count)
            window.contentView = nil
            window.close()
        }
        try await render("start", content, 980, 620)
        try await render("welcome", OnboardingView(viewModel: model, onFinish: { _ in }), 904, 556, dark: true)
        try await render("paste", PastedPaperSheet(viewModel: model), 640, 440)
        model.loadSamplePaper()
        try await render("overview", content, 1320, 820, dark: true)
        model.workspaceMode = .reader
        let selection = ReaderTextSelection(paragraphID: 2, side: .original, text: "fictional",
            context: ReadingGuideBuilder.sampleParagraphs[1], rangeLocation: 10, rangeLength: 9)
        model.captureTextSelection(selection)
        model.isInspectorPresented = true
        model.paragraphSearchText = "paper"
        try await Task.sleep(for: .milliseconds(150))
        try await render("narrow", content, 980, 620, dark: true)
        model.paragraphSearchText = ""
        for width in [1180, 1399, 1400, 1600] {
            try await render("reader-\(width)", content, CGFloat(width), 820, dark: width == 1400)
        }
        model.isInspectorPresented = false
        model.isQuickLookupPresented = true
        try await render("quick", content, 980, 620)
        model.editSelectionNote()
        model.saveSelectionNote("练习文档。核对这句话的出处后再引用。")
        try await render("note", content, 980, 620)
        try await render("note-wide", content, 1440, 820, dark: true)
        let paragraphs = ["引言", "在双语阅读中，首先找到原文，再将段落与笔记一起保存。", "Methods", ReadingGuideBuilder.sampleExcerpt]
        let text = paragraphs.joined(separator: "\n\n")
        precondition(model.applyLoadedPaper(PaperDocument(
            name: "Cross-language reading and source attribution in long research documents — 跨语言阅读与段落笔记的长期追踪研究.pdf",
            checksum: Hashing.sha256(text), cleanedText: text, paragraphs: paragraphs,
            excludedReferenceParagraphs: [], referenceSectionTitle: nil)))
        model.settings.readingAppearance.fontSize = 24
        model.workspaceMode = .reader
        model.isInspectorPresented = false
        try await render("large", content, 980, 620)
        model.showLibrary()
        model.isLibraryPresented = false
        try await render("library", PaperLibraryView(viewModel: model), 660, 540)
        let source = #"""
        # Results

        At dusk, the open paths cooled faster than the sheltered paths (Table 1). The difference was largest just after sunset.

        Table 1. Temperature change after sunset.

        | Path | Change |
        | --- | --- |
        | Open | −3.1 °C |
        | Sheltered | −1.2 °C |

        # Discussion

        This short observation period limits how far we can extend the results to other seasons.
        """#
        let paper = AcademicMarkdownProcessor.assignParagraphs(in: AcademicMarkdownProcessor.parse(source))
        model.settings.readingAppearance.fontSize = 17
        precondition(model.applyLoadedPaper(PaperDocument(
            name: "Dusk on urban footpaths.pdf", checksum: Hashing.sha256(source),
            cleanedText: paper.paragraphs.joined(separator: "\n\n"), paragraphs: paper.paragraphs,
            excludedReferenceParagraphs: [], referenceSectionTitle: nil, sourceMarkdown: source,
            markdownSegments: paper.segments, extractionEngine: .minerU)))
        model.workspaceMode = .reader
        model.displayMode = .bilingual
        let translations = ["结果", "黄昏时，开阔小径比有遮蔽的小径降温更快（表 1）。日落后不久，两者的温差最大。",
                            "表 1. 日落后的温度变化。", "讨论", "观察时间较短，结果能否推广到其他季节仍有待验证。"]
        precondition(model.paragraphResults.count == translations.count)
        for index in translations.indices {
            model.paragraphResults[index].translation = translations[index]
            model.paragraphResults[index].status = .ok
        }
        model.statusMessage = "Practice paper · Fictional data"
        model.toggleBookmark(for: 2)
        try await render("bilingual", content, 1200, 800)
        let passage = model.paragraphResults[1]
        let links = model.resourceIndex.links(in: passage.original)
        precondition(links.count == 1)
        model.showResource(links[0], from: passage)
        try await render("table", content, 980, 620)
        model.goBackInReading()
        try await render("back", content, 980, 620, dark: true)
        model.flushPendingSaves()
        if let i = CommandLine.arguments.firstIndex(of: "--copy-fixture"), CommandLine.arguments.indices.contains(i+1) {
            try FileManager.default.copyItem(at: root, to: URL(fileURLWithPath: CommandLine.arguments[i+1]))
        }
    }
}
