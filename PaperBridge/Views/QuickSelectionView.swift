import AppKit
import SwiftUI

struct QuickSelectionView: View {
    @ObservedObject var viewModel: PaperReaderViewModel
    @Binding var showAbove: Bool
    @State private var preferredTranslation = ""
    @State private var isSavingTerm = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top) {
                Text(viewModel.activeTextSelection?.text ?? "").font(.callout.weight(.semibold)).lineLimit(2)
                Spacer()
                if let selection = viewModel.activeTextSelection {
                    LookupCopyButton(text: selection.text, label: "Copy selected text")
                }
                LookupLanguageMenu(language: $viewModel.explanationLanguage)
                Button { showAbove.toggle() } label: {
                    Image(systemName: showAbove ? "arrow.down.to.line" : "arrow.up.to.line")
                }
                .buttonStyle(.borderless)
                .help(showAbove ? "Move lookup to the bottom" : "Move lookup to the top")
                .accessibilityLabel(showAbove ? "Move lookup to the bottom" : "Move lookup to the top")
                Button { viewModel.isQuickLookupPresented = false } label: { Image(systemName: "xmark") }
                    .buttonStyle(.borderless).accessibilityLabel("Close quick lookup")
            }
            HStack(spacing: 8) {
                Button("Translate", action: viewModel.translateTextSelection)
                    .disabled(!viewModel.canLookupSelection)
                    .help("Translate only the selected text into \(viewModel.selectionTargetLanguage.displayName)")
                Button("Explain", action: viewModel.explainTextSelection)
                    .disabled(!viewModel.canLookupSelection)
                    .help("Explain the selection in \(viewModel.explanationLanguage.displayName)")
                Menu("Highlight") {
                    ForEach(PaperHighlightColor.allCases) { color in
                        Button(color.displayName) { viewModel.applyHighlight(color) }
                    }
                    if viewModel.activeSelectionAnnotation?.highlightColor != nil {
                        Divider()
                        Button("Remove Highlight", action: viewModel.removeSelectionHighlight)
                    }
                }
                .fixedSize()
            }
            if viewModel.isSelectionLookupBusy {
                HStack {
                    ProgressView().controlSize(.small)
                    Text(viewModel.selectionLookupStatus).font(.caption)
                    Spacer()
                    Button("Cancel", action: viewModel.cancelSelectionLookup)
                }
            }
            if !viewModel.selectionTranslation.isEmpty || !viewModel.selectionExplanation.isEmpty {
                ScrollView {
                    VStack(alignment: .leading, spacing: 12) {
                        if !viewModel.selectionTranslation.isEmpty {
                            lookupResult("Translation", text: viewModel.selectionTranslation,
                                         language: viewModel.selectionTargetLanguage)
                        }
                        if !viewModel.selectionExplanation.isEmpty {
                            lookupResult("Explanation", text: viewModel.selectionExplanation,
                                         language: viewModel.explanationLanguage)
                        }
                    }.frame(maxWidth: .infinity, alignment: .leading)
                }.frame(maxHeight: 160)
            }
            if let error = viewModel.selectionLookupError {
                Text(error).font(.caption).foregroundStyle(.red).lineLimit(4)
            }
            if isSavingTerm {
                TextField("Preferred translation", text: $preferredTranslation).textFieldStyle(.roundedBorder)
                HStack {
                    Button("Save Term") {
                        if viewModel.saveSelectedTerm(translation: preferredTranslation) { isSavingTerm = false }
                    }.disabled(preferredTranslation.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    Button("Cancel") { isSavingTerm = false }
                }
            } else {
                HStack {
                    Button("Save Term...") {
                        preferredTranslation = viewModel.selectionTranslation
                        isSavingTerm = true
                    }.disabled((viewModel.activeTextSelection?.text.count ?? 0) > 160)
                    Spacer()
                    Button(viewModel.activeSelectionAnnotation?.note.isEmpty == false ? "Edit Note" : "Add Note",
                           action: viewModel.editSelectionNote)
                        .help("Write a note in the inspector (Shift-Command-N)")
                }
            }
            if !viewModel.isSelectionLookupBusy && !viewModel.selectionLookupStatus.isEmpty {
                Text(viewModel.selectionLookupStatus).font(.caption).foregroundStyle(.secondary).lineLimit(3)
            }
        }
        .padding(16).frame(width: 370)
        .background(PaperBridgeTheme.surface, in: RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(PaperBridgeTheme.border))
        .shadow(color: .black.opacity(0.10), radius: 10, y: 4)
        .onChange(of: viewModel.activeTextSelection?.identity) { _, _ in isSavingTerm = false }
    }

    private func lookupResult(_ name: String, text: String, language: ReaderLanguage) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text("\(name) · \(language.displayName)").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                Spacer()
                LookupCopyButton(text: text, label: "Copy \(name.lowercased())")
            }
            Text(text).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
        }
    }
}

struct LookupLanguageMenu: View {
    @Binding var language: ReaderLanguage

    var body: some View {
        Menu {
            Picker("Explanation language", selection: $language) {
                ForEach(ReaderLanguage.allCases) { value in
                    Text(value.displayName).tag(value)
                }
            }.pickerStyle(.inline)
        } label: {
            Image(systemName: "globe")
        }
        .menuStyle(.borderlessButton)
        .menuIndicator(.hidden)
        .fixedSize()
        .accessibilityLabel("Explanation language")
        .accessibilityValue(language.displayName)
        .help("Explanation language · \(language.displayName)")
    }
}

struct LookupCopyButton: View {
    let text: String
    let label: String
    @State private var copied = false

    var body: some View {
        Button {
            let pasteboard = NSPasteboard.general
            pasteboard.clearContents()
            copied = pasteboard.setString(text, forType: .string)
        } label: {
            Image(systemName: copied ? "checkmark" : "doc.on.doc").frame(width: 18, height: 18)
        }
        .buttonStyle(.borderless)
        .accessibilityLabel(copied ? "Copied" : label)
        .help(copied ? "Copied" : label)
        .onChange(of: text) { _, _ in copied = false }
        .task(id: copied) {
            guard copied else { return }
            do { try await Task.sleep(for: .seconds(1.5)) } catch { return }
            copied = false
        }
    }
}
