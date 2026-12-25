import SwiftUI

struct PaperLibraryView: View {
    private enum Scope: String, CaseIterable {
        case all = "All papers"
        case started = "In progress"
        case complete = "Translated"

        func includes(_ entry: LibraryEntry) -> Bool {
            switch self {
            case .all: return true
            case .started: return entry.translatedCount > 0 && entry.translatedCount < entry.paragraphCount
            case .complete: return entry.paragraphCount > 0 && entry.translatedCount == entry.paragraphCount
            }
        }
    }

    @ObservedObject var viewModel: PaperReaderViewModel
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var scope = Scope.all
    @State private var editing: LibraryEntry?
    @State private var title = ""
    @State private var tags = ""
    @FocusState private var searchFocused: Bool

    var body: some View {
        let words = query.split(whereSeparator: \.isWhitespace)
        let entries = viewModel.libraryEntries.filter { scope.includes($0) && $0.matches(words) }
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .firstTextBaseline) {
                Text("Paper Library").font(.system(size: 24, weight: .semibold, design: .serif))
                Text("\(entries.count) of \(viewModel.libraryEntries.count)").monospacedDigit().foregroundStyle(.secondary)
                Spacer()
                Button("Done") { dismiss() }.keyboardShortcut(.cancelAction)
            }
            Text("Reopen a paper with its notes, translations and reading position. This library is stored on this Mac.")
                .foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 12) {
                TextField("Search titles or tags", text: $query)
                    .textFieldStyle(.roundedBorder)
                    .focused($searchFocused)
                    .onSubmit {
                        if let entry = entries.first, entries.count == 1 { viewModel.openLibraryPaper(entry) }
                    }
                Picker("Translation progress", selection: $scope) {
                    ForEach(Scope.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                }
                .labelsHidden().frame(width: 146)
                if !query.isEmpty || scope != .all {
                    Button("Clear", action: resetFilters).buttonStyle(.link)
                }
            }
            if entries.isEmpty {
                ContentUnavailableView {
                    Label(viewModel.libraryEntries.isEmpty ? "No saved papers" : "No matching papers", systemImage: "books.vertical")
                } description: {
                    Text(viewModel.libraryEntries.isEmpty ? "Open a PDF or paste text to add your first paper." : "Try another title, tag or translation status.")
                } actions: {
                    if !viewModel.libraryEntries.isEmpty { Button("Show All Papers", action: resetFilters) }
                }
            } else {
                List(entries) { entry in
                    HStack(spacing: 12) {
                        Button { viewModel.openLibraryPaper(entry) } label: {
                            VStack(alignment: .leading, spacing: 6) {
                                Text(entry.title).font(.body.weight(.semibold)).lineLimit(2)
                                    .multilineTextAlignment(.leading)
                                HStack(spacing: 8) {
                                    if viewModel.loadedPaper?.libraryStorageID == entry.id {
                                        Text("Open").foregroundStyle(PaperBridgeTheme.accent)
                                    }
                                    Text(entry.paragraphCount == 0 ? "Original PDF" : "\(entry.translatedCount) / \(entry.paragraphCount) translated")
                                        .monospacedDigit()
                                    Text(entry.lastOpened.formatted(date: .abbreviated, time: .shortened))
                                    if !entry.tags.isEmpty {
                                        Text(entry.tags.joined(separator: " · ")).lineLimit(1).truncationMode(.tail)
                                    }
                                }
                                .font(.callout).foregroundStyle(PaperBridgeTheme.originalLabel)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.vertical, 8).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .disabled(viewModel.isBusy)
                        .help(entry.title)
                        Button {
                            viewModel.libraryError = nil
                            title = entry.title
                            tags = entry.tags.joined(separator: ", ")
                            editing = entry
                        } label: { Image(systemName: "pencil") }
                        .accessibilityLabel("Edit the title and tags for \(entry.title)")
                        .help("Edit library title and tags")
                    }
                }
                .listStyle(.inset)
                .scrollContentBackground(.hidden)
                .background(PaperBridgeTheme.surface, in: RoundedRectangle(cornerRadius: 8))
            }
            if viewModel.isBusy { Text("Finish or cancel the current task before opening another paper.").font(.callout) }
            if editing == nil, let error = viewModel.libraryError ?? viewModel.workspaceSaveError {
                Text(error).foregroundStyle(.red).font(.callout).textSelection(.enabled)
            }
        }
        .padding(24)
        .frame(width: 660, height: 520)
        .background(PaperBridgeTheme.canvas)
        .onAppear { searchFocused = true }
        .sheet(item: $editing, onDismiss: { viewModel.libraryError = nil }) { entry in
            VStack(alignment: .leading, spacing: 16) {
                Text("Edit library label").font(.title2.weight(.semibold))
                Text("The paper and its original file stay unchanged.").foregroundStyle(.secondary)
                LabeledContent("Title") { TextField("Paper title", text: $title).labelsHidden() }
                LabeledContent("Tags") { TextField("Separate tags with commas", text: $tags).labelsHidden() }
                if let error = viewModel.libraryError {
                    Text(error).foregroundStyle(.red).fixedSize(horizontal: false, vertical: true)
                }
                HStack {
                    Spacer()
                    Button("Cancel") { editing = nil }.keyboardShortcut(.cancelAction)
                    Button("Save Label") {
                        if viewModel.updateLibraryMetadata(entry, title: title, tags: tags) {
                            editing = nil
                            resetFilters()
                        }
                    }
                    .keyboardShortcut(.defaultAction)
                    .disabled(title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .textFieldStyle(.roundedBorder)
            .padding(24).frame(width: 460)
            .interactiveDismissDisabled()
        }
    }

    private func resetFilters() {
        scope = .all
        query = ""
        searchFocused = true
    }
}

struct GlossaryView: View {
    @ObservedObject var viewModel: PaperReaderViewModel
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var pendingRemoval: SavedTerm?

    var body: some View {
        let termQuery = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let terms = viewModel.glossary.filter {
            termQuery.isEmpty || $0.source.localizedCaseInsensitiveContains(termQuery) ||
                $0.translation.localizedCaseInsensitiveContains(termQuery)
        }
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Text("Saved Terminology").font(.system(size: 24, weight: .semibold, design: .serif))
                Spacer()
                Button("Done") { dismiss() }.keyboardShortcut(.cancelAction)
            }
            Text("Saved terms guide future requests in the same language direction. Existing translations stay unchanged.")
                .font(.callout).foregroundStyle(.secondary)
            TextField("Search terms or translations", text: $query).textFieldStyle(.roundedBorder)
            List(terms) { term in
                HStack {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(term.source).fontWeight(.semibold).textSelection(.enabled)
                        Text(term.translation).textSelection(.enabled)
                        Text("\(term.sourceLanguage.displayName) → \(term.targetLanguage.displayName)")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer()
                    Button("Remove…") { pendingRemoval = term }
                        .accessibilityLabel("Remove \(term.source)")
                }.padding(.vertical, 8)
            }
            .overlay {
                if terms.isEmpty {
                    ContentUnavailableView {
                        Label(viewModel.glossary.isEmpty ? "No saved terms" : "No matching terms", systemImage: "character.book.closed")
                    } description: {
                        Text(viewModel.glossary.isEmpty ? "Select a short phrase in a paper and choose Save Term." : "Try the original word or its translation.")
                    } actions: {
                        if !termQuery.isEmpty { Button("Clear Search") { query = "" } }
                    }
                }
            }
            if let error = viewModel.workspaceSaveError { Text(error).font(.caption).foregroundStyle(.red) }
        }
        .padding(24).frame(width: 580, height: 460)
        .background(PaperBridgeTheme.canvas)
        .alert("Remove saved term?", isPresented: Binding(
            get: { pendingRemoval != nil },
            set: { if !$0 { pendingRemoval = nil } }
        ), presenting: pendingRemoval) { term in
            Button("Cancel", role: .cancel) {}
            Button("Remove", role: .destructive) { viewModel.removeTerm(term) }
        } message: { term in
            Text("\(term.source) → \(term.translation)\nExisting translations stay unchanged.")
        }
    }
}
