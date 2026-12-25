import Foundation

struct PersistedWorkspace: Codable {
    let version: Int
    let settings: AppSettings
    let paper: PaperDocument
    let paragraphResults: [ParagraphResult]
    let connectedTranslation: ConnectedTranslationResult?
    let summaries: SummaryResult?
    let selectedParagraphID: Int?
    let displayMode: ReaderDisplayMode
    let workspaceMode: ReaderWorkspaceMode
    let explanationLanguage: ReaderLanguage
    let explanationText: String
    let annotations: [PaperAnnotation]
    let bookmarkedParagraphIDs: Set<Int>
    let isInspectorPresented: Bool
    let readingPositions: [String: ReadingPosition]?

    init(
        settings: AppSettings,
        paper: PaperDocument,
        paragraphResults: [ParagraphResult],
        connectedTranslation: ConnectedTranslationResult?,
        summaries: SummaryResult?,
        selectedParagraphID: Int?,
        displayMode: ReaderDisplayMode,
        workspaceMode: ReaderWorkspaceMode,
        explanationLanguage: ReaderLanguage,
        explanationText: String,
        annotations: [PaperAnnotation],
        bookmarkedParagraphIDs: Set<Int>,
        isInspectorPresented: Bool,
        readingPositions: [String: ReadingPosition]? = nil
    ) {
        self.version = 1
        self.settings = settings
        self.paper = paper
        self.paragraphResults = paragraphResults
        self.connectedTranslation = connectedTranslation
        self.summaries = summaries
        self.selectedParagraphID = selectedParagraphID
        self.displayMode = displayMode
        self.workspaceMode = workspaceMode
        self.explanationLanguage = explanationLanguage
        self.explanationText = explanationText
        self.annotations = annotations
        self.bookmarkedParagraphIDs = bookmarkedParagraphIDs
        self.isInspectorPresented = isInspectorPresented
        self.readingPositions = readingPositions
    }
}

final class WorkspaceStore {
    private let fileManager: FileManager
    private let rootURL: URL
    private let workspacesURL: URL
    private let settingsURL: URL
    private let lastWorkspaceURL: URL
    private let libraryURL: URL
    private let glossaryURL: URL
    private let queue = DispatchQueue(label: "com.haoyunli.PaperBridge.workspace-store", qos: .utility)
    var onSaveStatus: ((String?) -> Void)?

    init(fileManager: FileManager = .default, rootURL: URL? = nil) {
        self.fileManager = fileManager

        let applicationSupport = fileManager.urls(
            for: .applicationSupportDirectory,
            in: .userDomainMask
        ).first ?? fileManager.temporaryDirectory
        self.rootURL = rootURL ?? applicationSupport.appendingPathComponent("PaperBridge", isDirectory: true)
        workspacesURL = self.rootURL.appendingPathComponent("Workspaces", isDirectory: true)
        settingsURL = self.rootURL.appendingPathComponent("settings.json")
        lastWorkspaceURL = self.rootURL.appendingPathComponent("last-workspace.json")
        libraryURL = self.rootURL.appendingPathComponent("library.json")
        glossaryURL = self.rootURL.appendingPathComponent("glossary.json")

        createDirectoriesIfNeeded()
    }

    func loadSettings() -> AppSettings? {
        queue.sync {
            decode(AppSettings.self, from: settingsURL)
        }
    }

    func loadLastWorkspace() -> PersistedWorkspace? {
        queue.sync {
            // The per-paper file is written first. An interrupted save can
            // leave a valid but stale recent copy, even without a JSON error.
            let recent = decodeFile(PersistedWorkspace.self, from: lastWorkspaceURL)
            guard let pointer = recent ?? decodeFile(PersistedWorkspace.self, from: lastWorkspaceURL.appendingPathExtension("backup"))
                else { return nil }
            let id = pointer.paper.libraryStorageID
            guard !id.isEmpty, !id.contains("/") else { return pointer }
            let primary = workspaceURL(for: id)
            if recent != nil, let file = try? primary.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate,
               let last = try? lastWorkspaceURL.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate,
               file < last { return pointer }
            if let current = decodeFile(PersistedWorkspace.self, from: primary),
               current.paper.libraryStorageID == id { return current }
            return pointer
        }
    }

    func loadWorkspace(checksum: String) -> PersistedWorkspace? {
        queue.sync {
            guard !checksum.isEmpty, !checksum.contains("/") else { return nil }
            let primary = workspaceURL(for: checksum)
            func matches(_ workspace: PersistedWorkspace) -> Bool {
                workspace.paper.libraryStorageID == checksum || workspace.paper.checksum == checksum
            }
            if let current = decodeFile(PersistedWorkspace.self, from: primary), matches(current) { return current }
            let backup = primary.appendingPathExtension("backup")
            guard fileManager.fileExists(atPath: primary.path) || fileManager.fileExists(atPath: backup.path)
                else { return nil }
            if let recent = decodeFile(PersistedWorkspace.self, from: lastWorkspaceURL), matches(recent) {
                return recent
            }
            guard let earlier = decodeFile(PersistedWorkspace.self, from: backup), matches(earlier) else { return nil }
            return earlier
        }
    }

    // Finish the archive before allowing any save with a different model.
    func archiveBeforeReopening(_ workspace: PersistedWorkspace, key: String) throws {
        try queue.sync { try writeVariant(workspace, key: key) }
    }

    private func writeVariant(_ workspace: PersistedWorkspace, key: String) throws {
        let directory = aiVariantsURL(checksum: workspace.paper.checksum)
        try fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
        // Variant replay order is based on the most recent save time.
        let url = directory.appendingPathComponent(Hashing.sha256(key) + ".json")
        try encode(workspace, to: [url], skipUnchanged: false)
    }

    func loadAIVariants(checksum: String) -> [PersistedWorkspace] {
        queue.sync {
            savedFiles(in: aiVariantsURL(checksum: checksum))
                .sorted { $0.date < $1.date }
                .compactMap { decode(PersistedWorkspace.self, from: $0.url) }
                .filter { $0.paper.checksum == checksum }
        }
    }

    private func aiVariantsURL(checksum: String) -> URL {
        rootURL.appendingPathComponent("AIVariants", isDirectory: true)
            .appendingPathComponent(Hashing.sha256(checksum), isDirectory: true)
    }

    func saveSettings(_ settings: AppSettings) {
        queue.async {
            do { try self.encode(settings, to: self.settingsURL) }
            catch { self.onSaveStatus?(error.localizedDescription) }
        }
    }

    func saveWorkspace(_ workspace: PersistedWorkspace, completion: ((String?) -> Void)? = nil) {
        queue.async {
            do {
                try self.writeWorkspace(workspace)
                (completion ?? self.onSaveStatus)?(nil)
            } catch { (completion ?? self.onSaveStatus)?(error.localizedDescription) }
        }
    }

    // Paper changes already wait for the serial queue to load the next workspace.
    // Report the old paper's final write before discarding its in-memory edits.
    func saveBeforeSwitch(_ workspace: PersistedWorkspace) throws {
        try queue.sync { try writeWorkspace(workspace) }
    }

    private func writeWorkspace(_ workspace: PersistedWorkspace) throws {
        var destinations = [self.workspaceURL(for: workspace.paper.checksum)]
        if workspace.paper.libraryStorageID != workspace.paper.checksum {
            destinations.append(self.workspaceURL(for: workspace.paper.libraryStorageID))
        }
        destinations.append(self.lastWorkspaceURL)
        try self.encode(workspace, to: destinations)
        var entries = self.readLibrary()
        if let index = entries.firstIndex(where: { $0.id == workspace.paper.libraryStorageID }) {
            entries[index].paragraphCount = workspace.paragraphResults.count
            entries[index].translatedCount = workspace.paragraphResults.lazy.filter { $0.status == .ok }.count
        } else {
            entries.append(self.libraryEntry(for: workspace, date: Date()))
        }
        try self.encode(entries, to: self.libraryURL)
    }

    func flush() { queue.sync {} }

    func loadLibrary() -> [LibraryEntry] {
        queue.sync { readLibrary().sorted { $0.lastOpened > $1.lastOpened } }
    }

    func updateLibraryEntry(checksum: String, title: String? = nil, tags: [String]? = nil, opened: Bool = false) throws {
        try queue.sync {
            var entries = readLibrary()
            guard let index = entries.firstIndex(where: { $0.id == checksum }) else {
                throw CocoaError(.fileNoSuchFile)
            }
            if let title, !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                entries[index].title = String(title.trimmingCharacters(in: .whitespacesAndNewlines).prefix(200))
            }
            if let tags {
                entries[index].tags = Array(Set(tags.map { String($0.trimmingCharacters(in: .whitespacesAndNewlines).prefix(40)) }
                    .filter { !$0.isEmpty })).sorted().prefix(20).map { $0 }
            }
            if opened { entries[index].lastOpened = Date() }
            try encode(entries, to: libraryURL)
        }
    }

    func loadGlossary() -> [SavedTerm] {
        queue.sync { decode([SavedTerm].self, from: glossaryURL) ?? [] }
    }

    func saveGlossary(_ terms: [SavedTerm]) throws {
        try queue.sync { try encode(terms, to: glossaryURL) }
    }

    private func libraryEntry(for workspace: PersistedWorkspace, date: Date) -> LibraryEntry {
        return LibraryEntry(id: workspace.paper.libraryStorageID, title: workspace.paper.suggestedLibraryTitle, tags: [], lastOpened: date,
                     paragraphCount: workspace.paragraphResults.count,
                     translatedCount: workspace.paragraphResults.lazy.filter { $0.status == .ok }.count)
    }

    private func readLibrary() -> [LibraryEntry] {
        if let entries = decodeFile([LibraryEntry].self, from: libraryURL) { return entries }
        // A backup index may predate the newest paper. Recover its labels,
        // then discover missing papers as we do for pre-library workspaces.
        var entries = decodeFile([LibraryEntry].self, from: libraryURL.appendingPathExtension("backup")) ?? []
        var seen = Set(entries.map(\.id))
        for file in savedFiles(in: workspacesURL).sorted(by: { $0.date > $1.date }) {
            guard let workspace = decode(PersistedWorkspace.self, from: file.url),
                  seen.insert(workspace.paper.libraryStorageID).inserted else { continue }
            entries.append(libraryEntry(for: workspace, date: file.date))
        }
        return entries
    }

    // Discover a lone .json.backup too, but never load both copies as separate saves.
    private func savedFiles(in directory: URL) -> [(url: URL, date: Date)] {
        let urls = (try? fileManager.contentsOfDirectory(at: directory,
            includingPropertiesForKeys: [.contentModificationDateKey])) ?? []
        let names = Set(urls.map(\.lastPathComponent))
        return urls.compactMap { file in
            let primary = file.pathExtension == "backup" ? file.deletingPathExtension() : file
            guard primary.pathExtension == "json",
                  file == primary || !names.contains(primary.lastPathComponent) else { return nil }
            let date = (try? file.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate
            return (primary, date ?? .distantPast)
        }
    }

    func clearAll() {
        queue.sync {
            try? fileManager.removeItem(at: rootURL)
            createDirectoriesIfNeeded()
        }
    }

    private func workspaceURL(for checksum: String) -> URL {
        workspacesURL.appendingPathComponent(checksum + ".json")
    }

    private func createDirectoriesIfNeeded() {
        try? fileManager.createDirectory(
            at: workspacesURL,
            withIntermediateDirectories: true
        )
    }

    private func decode<T: Decodable>(_ type: T.Type, from url: URL) -> T? {
        decodeFile(type, from: url) ?? decodeFile(type, from: url.appendingPathExtension("backup"))
    }

    private func decodeFile<T: Decodable>(_ type: T.Type, from url: URL) -> T? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return try? decoder.decode(type, from: data)
    }

    private func encode<T: Codable>(_ value: T, to url: URL) throws {
        try encode(value, to: [url])
    }

    private func encode<T: Codable>(_ value: T, to urls: [URL], skipUnchanged: Bool = true) throws {
        createDirectoriesIfNeeded()

        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        encoder.outputFormatting = [.sortedKeys]
        let data = try encoder.encode(value)
        // Keep the last readable version. A damaged primary must never replace
        // the good backup when a recovered workspace is saved again.
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        var verifiedPrevious: Data?
        for url in urls {
            if let previous = try? Data(contentsOf: url) {
                if previous == data {
                    if skipUnchanged { continue }
                } else if previous == verifiedPrevious || (try? decoder.decode(T.self, from: previous)) != nil {
                    // A revision, its library alias, and the last workspace often
                    // contain exactly the same bytes. Validate those just once.
                    verifiedPrevious = previous
                    try previous.write(to: url.appendingPathExtension("backup"), options: .atomic)
                }
            }
            try data.write(to: url, options: .atomic)
        }
    }
}
