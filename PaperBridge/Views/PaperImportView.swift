import SwiftUI

struct PaperImportView: View {
    @ObservedObject var viewModel: PaperReaderViewModel
    let onShowSetup: () -> Void

    var body: some View {
        GeometryReader { geometry in
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Open a paper")
                            .font(.system(size: 36, weight: .semibold, design: .serif))
                        Text("Drop a PDF here or paste an abstract. You can read, highlight and take notes without setting up a model.")
                            .font(.title3)
                            .foregroundStyle(PaperBridgeTheme.originalLabel)
                            .lineSpacing(3)
                            .fixedSize(horizontal: false, vertical: true)
                            .frame(maxWidth: 560, alignment: .leading)
                    }
                    HStack(spacing: 12) {
                        Button(action: viewModel.showImporter) {
                            Label("Open PDF…", systemImage: "doc.badge.plus").padding(.horizontal, 8)
                        }
                        .buttonStyle(.borderedProminent)
                        .help("Open a PDF (Command-O)")
                        Button(action: viewModel.showPasteSheet) {
                            Label(viewModel.manualInputText.isEmpty ? "Paste Text…" : "Resume Draft…",
                                  systemImage: "text.badge.plus")
                        }
                        .help("Paste an abstract or paper (Shift-Command-V)")
                        if viewModel.isBusy {
                            ProgressView().controlSize(.small)
                            Text(viewModel.statusMessage).font(.callout)
                        }
                    }
                    .disabled(viewModel.isBusy)
                    .controlSize(.large)
                    if let recent = viewModel.libraryEntries.first {
                        Button {
                            viewModel.openLibraryPaper(recent)
                        } label: {
                            Label("Continue reading  ·  \(recent.title)", systemImage: "clock")
                                .lineLimit(1).truncationMode(.middle)
                        }
                        .buttonStyle(.link)
                        .disabled(viewModel.isBusy)
                    }
                    practicePaper
                    HStack(spacing: 12) {
                        Image(systemName: "internaldrive").accessibilityHidden(true)
                        Text(viewModel.settings.aiProvider == .ollama
                             ? "Papers and notes stay on this Mac. Ollama translates locally."
                             : "Papers stay on this Mac. Enabled OpenAI requests send text and may incur API charges.")
                            .fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 0)
                        Button(viewModel.settings.aiProvider == .ollama ? "Local AI Setup…" : "OpenAI Settings…",
                               action: onShowSetup)
                            .buttonStyle(.link)
                            .fixedSize()
                    }
                    .font(.callout)
                    .foregroundStyle(PaperBridgeTheme.originalLabel)
                }
                .foregroundStyle(PaperBridgeTheme.ink)
                .frame(maxWidth: 680, alignment: .leading)
                .padding(.horizontal, 32)
                .padding(.vertical, 24)
                .frame(maxWidth: .infinity, minHeight: geometry.size.height)
            }
        }
    }

    private var practicePaper: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .firstTextBaseline) {
                Text("Bilingual reading")
                    .font(.system(size: 21, weight: .semibold, design: .serif))
                Spacer()
                Text("Practice excerpt").font(.callout).foregroundStyle(.secondary)
            }
            Divider()
            VStack(alignment: .leading, spacing: 8) {
                Text("Original · English").font(.callout.weight(.medium)).foregroundStyle(PaperBridgeTheme.accent)
                Text(ReadingGuideBuilder.sampleExcerpt)
                    .font(.system(size: 17, design: .serif))
                    .lineSpacing(4)
            }
            VStack(alignment: .leading, spacing: 8) {
                Text("Translation · Simplified Chinese").font(.callout.weight(.medium))
                    .foregroundStyle(PaperBridgeTheme.translationInk)
                Text("跨语言阅读论文，不能只逐句翻译。读者还需要把论点与支撑它的方法和证据联系起来。")
                    .font(.system(size: 16))
                    .lineSpacing(5)
                    .environment(\.locale, Locale(identifier: "zh-Hans"))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
            .background(PaperBridgeTheme.translationSoft, in: RoundedRectangle(cornerRadius: 8))
            HStack(spacing: 12) {
                Button("Try a Practice Paper", action: viewModel.loadSamplePaper)
                    .disabled(viewModel.isBusy)
                Text("Fictional sample · No model required")
                    .font(.callout).foregroundStyle(.secondary)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(24)
        .background(PaperBridgeTheme.surface, in: RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(PaperBridgeTheme.border))
    }
}

struct PastedPaperSheet: View {
    @ObservedObject var viewModel: PaperReaderViewModel
    @FocusState private var focused: Bool
    @State private var isClearingDraft = false

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Read pasted text")
                .font(.system(size: 24, weight: .semibold, design: .serif))
            Text("Paste an abstract or a full paper. The opening text becomes the library label. Reopening the same text restores your edits.")
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            TextEditor(text: $viewModel.manualInputText)
                .font(.system(size: 16, design: .serif))
                .lineSpacing(4)
                .focused($focused)
                .accessibilityLabel("Paper text")
                .scrollContentBackground(.hidden)
                .padding(12)
                .background(PaperBridgeTheme.surface, in: RoundedRectangle(cornerRadius: 8))
                .overlay(RoundedRectangle(cornerRadius: 8)
                    .strokeBorder(focused ? PaperBridgeTheme.accent : PaperBridgeTheme.border))
            HStack {
                Button("Clear", role: .destructive) { isClearingDraft = true }
                    .disabled(viewModel.manualInputText.isEmpty)
                Text("Cancel keeps this draft until you quit.").font(.caption).foregroundStyle(.secondary)
                Spacer()
                Button("Cancel") { viewModel.isPastePresented = false }.keyboardShortcut(.cancelAction)
                Button("Open Paper", action: viewModel.loadTextInput)
                    .buttonStyle(.borderedProminent)
                    .keyboardShortcut(.return, modifiers: .command)
                    .disabled(!viewModel.canLoadInputText)
                    .help("Open pasted text (Command-Return)")
            }
        }
        .padding(24)
        .frame(width: 640, height: 440)
        .background(PaperBridgeTheme.canvas)
        .onAppear { focused = true }
        .confirmationDialog("Clear all pasted text?", isPresented: $isClearingDraft) {
            Button("Clear Text", role: .destructive) {
                viewModel.manualInputText = ""
                focused = true
            }
        }
    }
}
