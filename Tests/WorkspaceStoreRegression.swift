import Foundation

@main
struct WorkspaceStoreRegression {
    static func main() throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent("paperbridge-workspace-\(UUID())")
        defer { try? FileManager.default.removeItem(at: root) }

        if CommandLine.arguments.contains("--benchmark") {
            try benchmark(at: root)
            return
        }
        try testAutosave(at: root.appendingPathComponent("autosave"))
        try testRecoveryIdentity(at: root.appendingPathComponent("identity"))
        try testLibraryRecovery(at: root.appendingPathComponent("library"))
        try testVariantRecovery(at: root.appendingPathComponent("variants"))
        print("Workspace store regression tests passed.")
    }

    static func workspace(_ id: String, libraryID: String? = nil, count: Int = 1, position: Int = 1) -> PersistedWorkspace {
        let paragraphs = (1...count).map { "Sample paragraph \($0). " + String(repeating: "A sentence with a number, 25, and a symbol, μ. ", count: 8) }
        let paper = PaperDocument(name: id, checksum: id, cleanedText: paragraphs.joined(separator: "\n\n"),
                                  paragraphs: paragraphs, excludedReferenceParagraphs: [], referenceSectionTitle: nil,
                                  libraryID: libraryID)
        let results = paragraphs.enumerated().map { index, text in
            ParagraphResult(id: index + 1, original: text,
                            translation: String(repeating: "这是一段用于测试工作区保存的文字。", count: 8), status: .ok)
        }
        return PersistedWorkspace(settings: AppSettings(), paper: paper, paragraphResults: results,
                                  connectedTranslation: nil, summaries: nil, selectedParagraphID: position,
                                  displayMode: .bilingual, workspaceMode: .reader, explanationLanguage: .english,
                                  explanationText: "Example", annotations: [], bookmarkedParagraphIDs: [1],
                                  isInspectorPresented: false, readingPositions: ["reader": ReadingPosition(paragraphID: position)])
    }

    static func benchmark(at root: URL) throws {
        let store = WorkspaceStore(rootURL: root)
        let samples = (1...10).map { workspace("revision", libraryID: "source", count: 800, position: $0) }
        store.saveWorkspace(samples.last!)
        store.flush()
        let data = try Data(contentsOf: root.appendingPathComponent("last-workspace.json"))
        print("800 paragraphs, \(data.count) bytes per snapshot, 3 destinations")
        func measure(_ snapshots: [PersistedWorkspace], name: String) {
            let start = DispatchTime.now().uptimeNanoseconds
            for snapshot in snapshots { store.saveWorkspace(snapshot) }
            store.flush()
            let elapsed = Double(DispatchTime.now().uptimeNanoseconds - start) / 1e6
            precondition(store.loadLastWorkspace()?.selectedParagraphID == snapshots.last?.selectedParagraphID)
            print(String(format: "%@ (%d saves, including queued writes and flush) %.1f ms", name, snapshots.count, elapsed))
        }
        measure(samples, name: "Changed positions")
        measure(Array(repeating: samples.last!, count: 10), name: "Repeated same snapshot")
    }

    static func testAutosave(at root: URL) throws {
        var store: WorkspaceStore? = WorkspaceStore(rootURL: root)
        let first = workspace("revision", libraryID: "source", count: 2)
        let second = workspace("revision", libraryID: "source", count: 2, position: 2)
        let files = ["Workspaces/revision.json", "Workspaces/source.json", "last-workspace.json"]
            .map { root.appendingPathComponent($0) }

        store?.saveWorkspace(first)
        store?.saveWorkspace(second)
        store?.flush()
        let copies = try files.map { try Data(contentsOf: $0) }
        precondition(Set(copies).count == 1, "Workspace aliases diverged")
        precondition(store?.loadLibrary().map(\.id) == ["source"], "Edit created an extra library entry")

        // Set an old timestamp so even a fast rewrite is detectable on coarse filesystems.
        let oldDate = Date(timeIntervalSince1970: 100)
        for file in files {
            try FileManager.default.setAttributes([.modificationDate: oldDate], ofItemAtPath: file.path)
        }
        store?.saveWorkspace(second)
        store?.flush()
        for file in files {
            let date = try file.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate
            precondition(date == oldDate, "An unchanged snapshot was rewritten")
        }

        let source = files[1]
        let backup = source.appendingPathExtension("backup")
        let goodBackup = try Data(contentsOf: backup)
        try Data("damaged".utf8).write(to: source)
        precondition(store?.loadWorkspace(checksum: "source")?.selectedParagraphID == 2,
                     "A readable last workspace should take priority over a stale library backup")
        store?.saveWorkspace(second)
        store?.flush()
        let retained = try Data(contentsOf: backup)
        precondition(retained == goodBackup, "Corrupt primary replaced the readable backup")
        precondition(store?.loadWorkspace(checksum: "source")?.selectedParagraphID == 2)

        // Switching papers must not copy the revision's backup over the previous paper.
        store?.saveWorkspace(workspace("other"))
        store?.saveWorkspace(first)
        store?.flush()
        try Data("damaged".utf8).write(to: files[2])
        precondition(store?.loadLastWorkspace()?.paper.checksum == "other")
        precondition(store?.loadWorkspace(checksum: "revision")?.selectedParagraphID == 1)

        // Finish queued saves even if the window relinquishes its last reference.
        let started = DispatchSemaphore(value: 0)
        let resume = DispatchSemaphore(value: 0)
        let finished = DispatchSemaphore(value: 0)
        store?.saveWorkspace(first) { error in
            precondition(error == nil)
            started.signal()
            resume.wait()
        }
        precondition(started.wait(timeout: .now() + 5) == .success)
        store?.saveWorkspace(second) { error in
            precondition(error == nil)
            finished.signal()
        }
        store = nil
        resume.signal()
        precondition(finished.wait(timeout: .now() + 5) == .success, "Final save was lost")
        precondition(WorkspaceStore(rootURL: root).loadLastWorkspace()?.selectedParagraphID == 2)
    }

    static func testRecoveryIdentity(at root: URL) throws {
        let store = WorkspaceStore(rootURL: root)
        let last = root.appendingPathComponent("last-workspace.json")
        let source = root.appendingPathComponent("Workspaces/source.json")
        let damaged = Data("damaged".utf8)
        let old = workspace("first-revision", libraryID: "source", count: 2)
        let latest = workspace("edited", libraryID: "source", count: 2, position: 2)
        try store.saveBeforeSwitch(old)
        let before = try Data(contentsOf: last)
        try store.saveBeforeSwitch(latest)
        try before.write(to: last)
        try FileManager.default.setAttributes([.modificationDate: Date(timeIntervalSince1970: 1)], ofItemAtPath: last.path)
        precondition(WorkspaceStore(rootURL: root).loadLastWorkspace()?.paper.checksum == "edited",
                     "A stale but valid recent copy replaced the newer per-paper archive")
        try damaged.write(to: last)
        let recovered = WorkspaceStore(rootURL: root).loadLastWorkspace()
        precondition(recovered?.paper.checksum == "edited" && recovered?.selectedParagraphID == 2,
                     "Reopening an old backup could roll back a healthy per-paper revision")
        try store.saveBeforeSwitch(recovered!)
        precondition(store.loadWorkspace(checksum: "source")?.selectedParagraphID == 2)
        try damaged.write(to: source)
        precondition(store.loadWorkspace(checksum: "source")?.selectedParagraphID == 2)
        try damaged.write(to: last)
        precondition(store.loadLastWorkspace()?.paper.checksum == "first-revision")
        precondition(store.loadWorkspace(checksum: "source")?.paper.checksum == "first-revision")
        try store.saveBeforeSwitch(workspace("unrelated"))
        precondition(store.loadWorkspace(checksum: "source")?.paper.libraryStorageID == "source",
                     "Recovery selected a different paper")
        try Data(contentsOf: last).write(to: source)
        precondition(store.loadWorkspace(checksum: "source")?.paper.libraryStorageID == "source",
                     "An unrelated primary was accepted as a matching workspace")
    }

    static func testLibraryRecovery(at root: URL) throws {
        let store = WorkspaceStore(rootURL: root)
        store.saveWorkspace(workspace("first"))
        try store.updateLibraryEntry(checksum: "first", title: "My title", tags: ["Review"])
        store.saveWorkspace(workspace("second", count: 2))
        store.flush()

        let index = root.appendingPathComponent("library.json")
        try Data("damaged".utf8).write(to: index)
        let recovered = store.loadLibrary()
        precondition(recovered.count == 2, "An older library index hid the latest paper")
        let first = recovered.first { $0.id == "first" }
        precondition(first?.title == "My title" && first?.tags == ["Review"], "Backup labels were lost")
        let second = root.appendingPathComponent("Workspaces/second.json")
        try FileManager.default.moveItem(at: second, to: second.appendingPathExtension("backup"))
        precondition(store.loadLibrary().count == 2, "Backup-only paper was not discovered")
        precondition(store.loadWorkspace(checksum: "second")?.paragraphResults.count == 2)
    }

    static func testVariantRecovery(at root: URL) throws {
        let store = WorkspaceStore(rootURL: root)
        try store.archiveBeforeReopening(workspace("paper", count: 2), key: "variant")
        try store.archiveBeforeReopening(workspace("paper", count: 2, position: 2), key: "variant")
        store.flush()
        precondition(store.loadAIVariants(checksum: "paper").map(\.selectedParagraphID) == [2])
        let file = root.appendingPathComponent("AIVariants/\(Hashing.sha256("paper"))/\(Hashing.sha256("variant")).json")
        try FileManager.default.removeItem(at: file)
        precondition(store.loadAIVariants(checksum: "paper").map(\.selectedParagraphID) == [1],
                     "The remaining model output was not discovered")
    }
}
