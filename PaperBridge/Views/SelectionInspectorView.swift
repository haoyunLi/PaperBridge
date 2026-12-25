import SwiftUI

struct SelectionInspectorView: View {
    enum Placement {
        case sidebar
        case bottomDrawer
    }

    @ObservedObject var viewModel: PaperReaderViewModel
    var placement: Placement = .sidebar
    @FocusState private var isNoteFocused: Bool

    var body: some View {
        Group {
            if placement == .bottomDrawer {
                bottomDrawerBody
            } else {
                sidebarBody
            }
        }
        .foregroundStyle(PaperBridgeTheme.ink)
        .background(PaperBridgeTheme.canvas)
        .onDisappear { viewModel.finishNoteEditing() }
    }

    private var sidebarBody: some View {
        selectionScrollView {
            VStack(alignment: .leading, spacing: 18) {
                inspectorHeader
                selectionContent
                supportingContent
            }
            .padding(18)
        }
    }

    // A focused TextEditor can sit below the visible part of a short drawer.
    // Only an explicit note command moves the scroll position.
    private func selectionScrollView<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        let body = content()
        return ScrollViewReader { proxy in
            ScrollView { body }
                .scrollIndicators(.visible)
                .task(id: viewModel.noteFocusRequest) {
                    guard let request = viewModel.noteFocusRequest,
                          let identity = viewModel.activeTextSelection?.identity else { return }
                    await Task.yield()
                    guard !Task.isCancelled, viewModel.noteFocusRequest == request,
                          viewModel.activeTextSelection?.identity == identity else { return }
                    proxy.scrollTo(identity, anchor: .center)
                    isNoteFocused = true
                    viewModel.noteFocusRequest = nil
                }
        }
    }

    private var bottomDrawerBody: some View {
        VStack(spacing: 0) {
            inspectorHeader
                .padding(.horizontal, 16)
                .padding(.vertical, 8)

            Divider()

            HStack(spacing: 0) {
                selectionScrollView {
                    selectionContent
                        .padding(14)
                }
                .frame(maxWidth: .infinity)

                Divider()

                ScrollView {
                    supportingContent
                        .padding(14)
                }
                .frame(maxWidth: .infinity)
                .scrollIndicators(.visible)
            }
        }
    }

    @ViewBuilder
    private var selectionContent: some View {
        if let selection = viewModel.activeTextSelection {
            selectionPanel(selection)
        } else {
            selectionEmptyState
        }
    }

    @ViewBuilder
    private var supportingContent: some View {
        VStack(alignment: .leading, spacing: 16) {
            if viewModel.activeTextSelection?.scope == .reader ||
                viewModel.activeTextSelection == nil {
                paragraphExplanationPanel
            }

            if !viewModel.annotations.isEmpty {
                savedAnnotationsPanel
            }
        }
    }

    private var inspectorHeader: some View {
        HStack(spacing: 8) {
            Text("Research Inspector")
                .font(.system(size: 17, weight: .semibold, design: .serif))
                .foregroundStyle(PaperBridgeTheme.ink)
                .lineLimit(1)
            Spacer(minLength: 4)
            if viewModel.activeTextSelection != nil {
                Button(action: viewModel.editSelectionNote) {
                    Image(systemName: "square.and.pencil")
                }
                .buttonStyle(.borderless)
                .accessibilityLabel("Edit selection note")
                .help("Edit selection note (Shift-Command-N)")
            }

            Button {
                viewModel.undoAnnotationChange()
            } label: {
                Image(systemName: "arrow.uturn.backward")
            }
            .buttonStyle(.borderless)
            .disabled(!viewModel.canUndoAnnotationChange)
            .accessibilityLabel("Undo highlight or note change")
            .help("Undo last highlight or note change")

            Button {
                viewModel.isInspectorPresented = false
            } label: {
                Image(systemName: placement == .bottomDrawer ? "xmark" : "sidebar.right")
            }
            .buttonStyle(.borderless)
            .help(placement == .bottomDrawer ? "Close inspector drawer" : "Hide inspector")
            .accessibilityLabel(
                placement == .bottomDrawer ? "Close inspector drawer" : "Hide inspector"
            )
        }
    }

    private func selectionPanel(_ selection: ReaderTextSelection) -> some View {
        let checksum = viewModel.loadedPaper?.checksum
        return VStack(alignment: .leading, spacing: 14) {
            HStack {
                Label(
                    selection.scope == .reader
                        ? "Paragraph \(selection.paragraphID)"
                        : selection.scope.displayName,
                    systemImage: selection.side == .original
                        ? "doc.text"
                        : "character.book.closed"
                )
                .font(.caption.weight(.semibold))

                Spacer()

                Text(selection.side.displayName)
                    .font(.caption)
                    .foregroundStyle(PaperBridgeTheme.originalLabel)
                LookupCopyButton(text: selection.text, label: "Copy selected text")
            }

            Text(selection.text)
                .font(.system(size: 15, weight: .regular, design: .serif))
                .lineLimit(placement == .bottomDrawer ? 3 : 8)
                .textSelection(.enabled)
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(
                    selection.side == .translation
                        ? PaperBridgeTheme.translationSoft
                        : PaperBridgeTheme.accentSoft,
                    in: RoundedRectangle(cornerRadius: 9, style: .continuous)
                )

            HStack(spacing: 8) {
                Button {
                    viewModel.translateTextSelection()
                } label: {
                    Label("Translate", systemImage: "character.book.closed")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(InspectorActionStyle(translates: true))
                .disabled(!viewModel.canLookupSelection)
                .help("Translate only the selected text into \(viewModel.selectionTargetLanguage.displayName)")

                Button {
                    viewModel.explainTextSelection()
                } label: {
                    Label("Explain", systemImage: "lightbulb")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(InspectorActionStyle())
                .disabled(!viewModel.canLookupSelection)
                .help("Explain the selection in \(viewModel.explanationLanguage.displayName)")
                LookupLanguageMenu(language: $viewModel.explanationLanguage)
            }

            if viewModel.isSelectionLookupBusy {
                HStack(spacing: 8) {
                    ProgressView()
                        .controlSize(.small)
                    Text(viewModel.selectionLookupStatus)
                        .font(.caption)
                        .foregroundStyle(PaperBridgeTheme.originalLabel)
                    Spacer()
                    Button("Cancel") {
                        viewModel.cancelSelectionLookup()
                    }
                    .buttonStyle(.borderless)
                }
            } else if let error = viewModel.selectionLookupError {
                Label(error, systemImage: "exclamationmark.triangle.fill")
                    .font(.caption)
                    .foregroundStyle(.orange)
                    .fixedSize(horizontal: false, vertical: true)
            } else if !viewModel.selectionLookupStatus.isEmpty {
                Text(viewModel.selectionLookupStatus)
                    .font(.caption)
                    .foregroundStyle(PaperBridgeTheme.originalLabel)
            }

            if !viewModel.selectionTranslation.isEmpty {
                resultPanel(
                    title: "Translation",
                    icon: "character.book.closed.fill",
                    text: viewModel.selectionTranslation,
                    accent: PaperBridgeTheme.translationInk,
                    background: PaperBridgeTheme.translationSoft
                )
            }

            if !viewModel.selectionExplanation.isEmpty {
                resultPanel(
                    title: "Simple Explanation",
                    icon: "lightbulb.fill",
                    text: viewModel.selectionExplanation,
                    accent: PaperBridgeTheme.warning,
                    background: PaperBridgeTheme.surface
                )
            }

            VStack(alignment: .leading, spacing: 9) {
                Text("Highlight")
                    .font(.callout.weight(.semibold))
                    .foregroundStyle(PaperBridgeTheme.originalLabel)

                HStack(spacing: 10) {
                    ForEach(PaperHighlightColor.allCases) { color in
                        Button {
                            viewModel.applyHighlight(color)
                        } label: {
                            Circle()
                                .fill(color.color)
                                .frame(width: 20, height: 20)
                                .overlay(
                                    Circle()
                                        .strokeBorder(
                                            viewModel.activeSelectionAnnotation?.highlightColor == color
                                                ? Color.primary
                                                : Color.primary.opacity(0.16),
                                            lineWidth: viewModel.activeSelectionAnnotation?.highlightColor == color
                                                ? 2
                                                : 1
                                        )
                                )
                        }
                        .buttonStyle(.plain)
                        .help("\(color.displayName) highlight")
                        .accessibilityLabel("\(color.displayName) highlight")
                    }

                    Spacer()

                    if viewModel.activeSelectionAnnotation?.highlightColor != nil {
                        Button("Remove Highlight") {
                            viewModel.removeSelectionHighlight()
                        }
                        .buttonStyle(.borderless)
                        .foregroundStyle(.red)
                    }
                }
            }

            VStack(alignment: .leading, spacing: 8) {
                Text("Note")
                    .font(.callout.weight(.semibold))
                    .foregroundStyle(PaperBridgeTheme.originalLabel)

                TextEditor(text: Binding(
                    get: { viewModel.noteText(for: selection) },
                    set: { viewModel.updateSelectionNote($0, for: selection, paperChecksum: checksum) }
                ))
                    .id(selection.identity)
                    .focused($isNoteFocused)
                    .accessibilityLabel("Note for selected passage")
                    .font(.body)
                    .scrollContentBackground(.hidden)
                    .padding(8)
                    .frame(minHeight: 76)
                    .background(
                        PaperBridgeTheme.inset,
                        in: RoundedRectangle(cornerRadius: 8, style: .continuous)
                    )
                    .overlay(
                        RoundedRectangle(cornerRadius: 8, style: .continuous)
                            .strokeBorder(isNoteFocused ? PaperBridgeTheme.accent : PaperBridgeTheme.border,
                                          lineWidth: isNoteFocused ? 2 : 1)
                    )

                HStack {
                    Text(viewModel.workspaceSaveError != nil ? "Not saved to disk" :
                         (viewModel.isNoteSavePending || viewModel.isWorkspaceSaving ? "Saving note..." : "Notes save automatically"))
                        .font(.caption).foregroundStyle(PaperBridgeTheme.originalLabel)
                    Spacer()
                    Button("Save Now") {
                        viewModel.finishNoteEditing()
                        viewModel.flushPendingSaves()
                    }
                    .buttonStyle(InspectorActionStyle())
                }
            }
        }
        .padding(14)
        .background(
            PaperBridgeTheme.surface,
            in: RoundedRectangle(cornerRadius: 14, style: .continuous)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .strokeBorder(PaperBridgeTheme.border)
        )
    }

    private var selectionEmptyState: some View {
        VStack(alignment: .leading, spacing: 10) {
            Image(systemName: "text.cursor")
                .font(.system(size: 24, weight: .medium))
                .foregroundStyle(PaperBridgeTheme.accent)

            Text("Select a word or passage")
                .font(.headline)

            Text("Select text in a paper, translation or summary to translate, explain or highlight it. Press ⇧⌘N to write a note.")
                .font(.callout)
                .foregroundStyle(PaperBridgeTheme.originalLabel)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(14)
        .background(
            PaperBridgeTheme.accentSoft,
            in: RoundedRectangle(cornerRadius: 12, style: .continuous)
        )
    }

    private var paragraphExplanationPanel: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Paragraph explanation")
                .font(.callout.weight(.semibold))
                .foregroundStyle(PaperBridgeTheme.accent)

            if let paragraph = viewModel.selectedParagraph {
                HStack {
                    Text("Paragraph \(paragraph.id)")
                        .font(.headline)
                    Spacer()
                    Menu {
                        Picker("Language", selection: $viewModel.explanationLanguage) {
                            ForEach(ReaderLanguage.allCases) { language in
                                Text(language.displayName).tag(language)
                            }
                        }.pickerStyle(.inline)
                    } label: {
                        Text(viewModel.explanationLanguage.displayName)
                            .lineLimit(1)
                            .foregroundStyle(PaperBridgeTheme.ink)
                    }
                    .menuStyle(.borderlessButton)
                    .accessibilityLabel("Explanation language")
                    .accessibilityValue(viewModel.explanationLanguage.displayName)
                    .frame(maxWidth: 150)
                }

                Text(paragraph.previewText)
                    .font(.caption)
                    .foregroundStyle(PaperBridgeTheme.originalLabel)
                    .lineLimit(4)

                Button {
                    viewModel.explainSelectedParagraph()
                } label: {
                    Label("Explain Full Paragraph", systemImage: "text.bubble")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(InspectorActionStyle())
                .disabled(!viewModel.canExplain)

                if !viewModel.explanationText.isEmpty {
                    resultPanel(
                        title: viewModel.explanationLanguage.displayName,
                        icon: "text.bubble",
                        text: viewModel.explanationText
                    )
                }
            } else {
                Text("Choose a paragraph's lightbulb button to explain the full paragraph.")
                    .font(.callout)
                    .foregroundStyle(PaperBridgeTheme.originalLabel)
            }
        }
        .padding(14)
        .background(
            PaperBridgeTheme.surface,
            in: RoundedRectangle(cornerRadius: 12, style: .continuous)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .strokeBorder(PaperBridgeTheme.border)
        )
    }

    private var savedAnnotationsPanel: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Saved annotations")
                    .font(.callout.weight(.semibold))
                    .foregroundStyle(PaperBridgeTheme.accent)
                Spacer()
                Text("\(viewModel.annotations.count)")
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(PaperBridgeTheme.originalLabel)
            }

            ForEach(viewModel.annotations.sorted { $0.createdAt > $1.createdAt }) { annotation in
                Button {
                    viewModel.activateAnnotation(annotation)
                } label: {
                    VStack(alignment: .leading, spacing: 5) {
                        HStack {
                            Text(annotation.resolvedScope == .reader
                                ? "P\(annotation.paragraphID) · \(annotation.side.displayName)"
                                : "\(annotation.resolvedScope.displayName) · \(annotation.side.displayName)")
                                .font(.caption.weight(.semibold))
                            Spacer()
                            if let color = annotation.highlightColor {
                                Circle()
                                    .fill(color.color)
                                    .frame(width: 9, height: 9)
                            }
                        }

                        if annotation.needsReview == true {
                            Label("Source changed · note preserved", systemImage: "exclamationmark.triangle")
                                .font(.caption)
                                .foregroundStyle(PaperBridgeTheme.originalLabel)
                        }
                        Text(annotation.quote)
                            .font(.caption)
                            .lineLimit(2)
                            .multilineTextAlignment(.leading)

                        if !annotation.note.isEmpty {
                            Text(annotation.note)
                                .font(.caption2)
                                .foregroundStyle(PaperBridgeTheme.originalLabel)
                                .lineLimit(2)
                                .multilineTextAlignment(.leading)
                        }
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                    .background(
                        PaperBridgeTheme.surface,
                        in: RoundedRectangle(cornerRadius: 8, style: .continuous)
                    )
                    .overlay(
                        RoundedRectangle(cornerRadius: 8, style: .continuous)
                            .strokeBorder(PaperBridgeTheme.border)
                    )
                }
                .buttonStyle(.plain)
                .contextMenu {
                    Button("Delete Annotation", role: .destructive) {
                        viewModel.removeAnnotation(id: annotation.id)
                    }
                }
            }
        }
    }

    private func resultPanel(
        title: String,
        icon: String,
        text: String,
        accent: Color = PaperBridgeTheme.accent,
        background: Color = PaperBridgeTheme.accentSoft
    ) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Label(title, systemImage: icon)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(accent)
                Spacer()
                LookupCopyButton(text: text, label: "Copy \(title.lowercased())")
            }

            Text(text)
                .font(.callout)
                .lineSpacing(3)
                .textSelection(.enabled)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            background,
            in: RoundedRectangle(cornerRadius: 9, style: .continuous)
        )
    }

}

// The native trailing inspector can use a different AppKit appearance from
// the reader. Resolve each label and its surface from the same SwiftUI theme.
private struct InspectorActionStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    var translates = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.callout.weight(.medium))
            .foregroundStyle(translates ? Color.white : PaperBridgeTheme.ink)
            .padding(.horizontal, 8)
            .frame(minHeight: 26)
            .background(translates ? PaperBridgeTheme.translationButton : PaperBridgeTheme.inset,
                        in: RoundedRectangle(cornerRadius: 6))
            .overlay(RoundedRectangle(cornerRadius: 6)
                .strokeBorder(translates ? Color.clear : PaperBridgeTheme.border))
            .contentShape(Rectangle())
            .opacity(!isEnabled ? 0.5 : configuration.isPressed ? 0.72 : 1)
    }
}
