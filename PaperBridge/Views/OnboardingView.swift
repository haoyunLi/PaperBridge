import Foundation
import SwiftUI

struct OnboardingView: View {
    private enum Page: Int, CaseIterable, Identifiable {
        case welcome, ollama, translation, minerU, explanation, ready

        var id: Int { rawValue }

        var title: String {
            switch self {
            case .welcome: return "Start reading"
            case .ollama: return "Ollama"
            case .translation: return "Translation model"
            case .minerU: return "MinerU parser"
            case .explanation: return "Explanation model"
            case .ready: return "Setup summary"
            }
        }

        var icon: String {
            switch self {
            case .welcome: return "book"
            case .ollama: return "cpu"
            case .translation: return "character.book.closed"
            case .minerU: return "doc.text.magnifyingglass"
            case .explanation: return "text.bubble"
            case .ready: return "checklist"
            }
        }
    }

    private struct StepStatus {
        let label: String
        var symbol: String? = nil
    }

    @ObservedObject var viewModel: PaperReaderViewModel
    let onFinish: (_ openPDF: Bool) -> Void
    @State private var page: Page = .welcome
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(spacing: 0) {
            stepRail
            VStack(spacing: 0) {
                ScrollView {
                    pageContent
                        .frame(maxWidth: .infinity, alignment: .topLeading)
                        .padding(28)
                }
                // Give each step its own scroll position without resetting on progress updates.
                .id(page)
                .transition(reduceMotion ? .identity : .opacity)
                .scrollIndicators(.visible)
                Divider()
                footer
            }
        }
        .frame(width: 904, height: 556)
        .background(PaperBridgeTheme.canvas)
        .tint(PaperBridgeTheme.accent)
        .task { viewModel.refreshLocalSetupStatus() }
    }

    private var stepRail: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 12) {
                AppIconBadge(size: 36)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text("PaperBridge")
                        .font(.system(size: 19, weight: .semibold, design: .serif))
                    Text("Getting started")
                        .font(.callout)
                        .foregroundStyle(PaperBridgeTheme.paperWhite.opacity(0.8))
                }
            }
            .padding(.horizontal, 8)
            .padding(.bottom, 20)

            ForEach(Page.allCases) { item in
                stepButton(item)
            }

            Spacer(minLength: 8)
            Button {
                viewModel.refreshLocalSetupStatus()
            } label: {
                Label(isChecking ? "Checking tools…" : "Refresh status", systemImage: "arrow.clockwise")
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(8)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(viewModel.isLocalSetupBusy || isChecking)
            .help("Check Ollama, local models and MinerU again")
        }
        .foregroundStyle(PaperBridgeTheme.paperWhite)
        .padding(.horizontal, 12)
        .padding(.vertical, 24)
        .frame(width: 232)
        .frame(maxHeight: .infinity, alignment: .topLeading)
        .background(PaperBridgeTheme.sidebar)
    }

    private func stepButton(_ item: Page) -> some View {
        let status = stepStatus(item)
        let isCurrent = page == item
        return Button {
            showPage(item)
        } label: {
            HStack(spacing: 8) {
                Image(systemName: item.icon)
                    .font(.system(size: 15))
                    .frame(width: 20)
                VStack(alignment: .leading, spacing: 4) {
                    Text(item.title)
                        .font(.body.weight(isCurrent ? .semibold : .regular))
                    if let status {
                        Text(status.label)
                            .font(.callout)
                            .foregroundStyle(PaperBridgeTheme.paperWhite.opacity(isCurrent ? 0.95 : 0.75))
                    }
                }
                Spacer(minLength: 0)
                if let symbol = status?.symbol {
                    Image(systemName: symbol)
                        .font(.callout)
                }
            }
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
            .background(isCurrent ? Color(nsColor: PaperBridgeTheme.accentNSColor) : Color.clear,
                        in: RoundedRectangle(cornerRadius: 8))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(item.title)
        .accessibilityValue(status?.label ?? "")
        .accessibilityAddTraits(isCurrent ? .isSelected : [])
    }

    private var isChecking: Bool {
        viewModel.isRefreshingModels || viewModel.isRefreshingMinerU
    }

    // A visit never marks a step complete. Installed tools may be offline or unused.
    private func stepStatus(_ item: Page) -> StepStatus? {
        let checking = StepStatus(label: "Checking…")
        let warning = StepStatus(label: "Needs attention", symbol: "exclamationmark.triangle")
        switch item {
        case .welcome, .ready:
            return nil
        case .ollama:
            if viewModel.isInstallingOllama { return StepStatus(label: "Setting up…", symbol: "clock") }
            if viewModel.isRefreshingModels { return checking }
            if viewModel.isOllamaReachable { return StepStatus(label: "Connected", symbol: "checkmark") }
            if viewModel.ollamaInstallError != nil { return warning }
            return StepStatus(label: viewModel.ollamaInstallation.isInstalled ? "Installed · offline" : "Not installed")
        case .minerU:
            if viewModel.isInstallingMinerU { return StepStatus(label: "Installing…", symbol: "clock") }
            if viewModel.isRefreshingMinerU { return checking }
            if viewModel.minerUInstallError != nil { return warning }
            if viewModel.minerUStatus.isAvailable {
                return StepStatus(label: viewModel.settings.pdfExtractionMode == .pdfKitOnly
                                  ? "Installed · off" : "Installed", symbol: "checkmark")
            }
            return StepStatus(label: viewModel.settings.pdfExtractionMode == .minerUOnly
                              ? "Required by settings" : "Optional")
        case .translation, .explanation:
            let models = item == .translation ? RecommendedOllamaModel.translationModels : RecommendedOllamaModel.assistantModels
            if models.contains(where: { $0.id == viewModel.activeModelDownloadID }) {
                return StepStatus(label: "Downloading…", symbol: "arrow.down.circle")
            }
            if viewModel.isRefreshingModels { return checking }
            if models.contains(where: { $0.id == viewModel.lastModelDownloadID }), viewModel.modelDownloadError != nil {
                return warning
            }
            guard viewModel.isOllamaReachable else { return StepStatus(label: "Ollama offline") }
            let selected = item == .translation ? viewModel.settings.translationModel : viewModel.settings.explainModel
            if viewModel.isModelInstalled(selected) {
                let shared = item == .explanation && selected == viewModel.settings.translationModel
                return StepStatus(label: shared ? "Uses translation model" : "Selected", symbol: "checkmark")
            }
            if models.contains(where: { viewModel.isModelInstalled($0.id) }) {
                return StepStatus(label: "Choose a model")
            }
            return StepStatus(label: item == .translation ? "No model selected" : "Optional")
        }
    }

    private func showPage(_ destination: Page) {
        withAnimation(reduceMotion ? nil : .easeOut(duration: 0.12)) {
            page = destination
        }
    }

    @ViewBuilder
    private var pageContent: some View {
        switch page {
        case .welcome: welcomePage
        case .ollama: ollamaPage
        case .translation: translationPage
        case .minerU: minerUPage
        case .explanation: explanationPage
        case .ready: readyPage
        }
    }

    private var welcomePage: some View {
        VStack(alignment: .leading, spacing: 24) {
            pageHeading(
                title: "Read without setup",
                detail: "Open a PDF to search, highlight and take notes. You can add translation and explanations whenever you need them."
            )

            SurfaceCard(contentPadding: 20) {
                VStack(alignment: .leading, spacing: 12) {
                    Text("Practice paper · Original")
                        .font(.callout.weight(.medium))
                        .foregroundStyle(PaperBridgeTheme.accent)
                    Text("Readers need to connect a claim to the method and evidence that support it.")
                        .font(.system(size: 17, design: .serif))
                        .lineSpacing(4)
                    Divider()
                    Text("Example translation")
                        .font(.callout.weight(.medium))
                        .foregroundStyle(PaperBridgeTheme.translationInk)
                    Text("读者需要把论文中的论点与支撑它的研究方法和证据联系起来。")
                        .font(.system(size: 16))
                        .lineSpacing(4)
                        .environment(\.locale, Locale(identifier: "zh-Hans"))
                }
                .foregroundStyle(PaperBridgeTheme.ink)
                .fixedSize(horizontal: false, vertical: true)
            }

            if viewModel.loadedPaper == nil {
                Button("Try the practice paper") {
                    viewModel.loadSamplePaper()
                    onFinish(false)
                }
                .disabled(viewModel.isBusy)
                .help("Open a fictional paper without sending a model request")
            }

            Text("Ollama runs on this Mac. For online translation, choose OpenAI in Settings → Models. Sending text requires permission each session and may incur API charges.")
                .font(.callout)
                .foregroundStyle(PaperBridgeTheme.originalLabel)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var ollamaPage: some View {
        VStack(alignment: .leading, spacing: 24) {
            pageHeading(
                title: "Run models on your Mac",
                detail: "Ollama runs local translation and explanation models. Start it before downloading a model, or skip this step to read without AI."
            )
            SurfaceCard(contentPadding: 20) {
                VStack(alignment: .leading, spacing: 16) {
                    HStack(spacing: 16) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Ollama")
                                .font(.headline)
                            Text(viewModel.ollamaInstallStatus)
                                .foregroundStyle(.secondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        Spacer(minLength: 0)
                        if viewModel.isInstallingOllama {
                            Button("Cancel setup", action: viewModel.cancelOllamaInstall)
                        } else if !viewModel.isOllamaReachable {
                            Button(viewModel.ollamaInstallation.isInstalled ? "Start Ollama" : "Install Ollama") {
                                viewModel.installOrStartOllama()
                            }
                            .buttonStyle(.borderedProminent)
                            .disabled(viewModel.isLocalSetupBusy || viewModel.isRefreshingModels)
                        }
                    }
                    if viewModel.isInstallingOllama {
                        setupProgress(viewModel.ollamaInstallProgress, label: "Ollama setup")
                    }
                    if let error = viewModel.ollamaInstallError, !viewModel.isOllamaReachable {
                        setupError(error)
                    }
                    Divider()
                    HStack {
                        Text("Installs in ~/Applications for your Mac account")
                            .foregroundStyle(.secondary)
                        Spacer()
                        Link("Official download", destination: URL(string: "https://ollama.com/download/mac")!)
                    }
                    .font(.callout)
                }
            }
            if viewModel.isOllamaReachable {
                Text("Choose a translation model next. If you already have one, check the selected model in Setup summary.")
            } else {
                Text("Already running Ollama? Choose Refresh status to check the connection. You can change the local address in Settings → Models.")
            }
        }
    }

    private var translationPage: some View {
        VStack(alignment: .leading, spacing: 16) {
            pageHeading(
                title: "Choose a translation model",
                detail: "Download one TranslateGemma model for local translation. Larger models need more disk space and memory."
            )
            Text("This Mac has \(physicalMemoryGB) GB of memory. Suggested model: \(suggestedTranslationModel.title)")
                .font(.callout.weight(.medium))
                .monospacedDigit()
            modelPrerequisite
            ForEach(RecommendedOllamaModel.translationModels) { model in
                modelCard(model)
            }
        }
    }

    private var minerUPage: some View {
        VStack(alignment: .leading, spacing: 24) {
            pageHeading(
                title: "Read complex PDFs with MinerU",
                detail: "Recommended for multi-column papers. MinerU detects sections, figures, tables and formulas to help preserve reading order in the reader and Markdown exports."
            )
            SurfaceCard(contentPadding: 20) {
                VStack(alignment: .leading, spacing: 16) {
                    HStack(spacing: 16) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(viewModel.minerUStatus.isAvailable ? "MinerU installed" : "MinerU parser")
                                .font(.headline)
                            Text("Includes a local Python environment and several GB of models. You can keep reading while they download.")
                                .foregroundStyle(.secondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        Spacer(minLength: 0)
                        if viewModel.isInstallingMinerU {
                            Button("Cancel setup", action: viewModel.cancelMinerUInstall)
                        } else {
                            Button(viewModel.minerUStatus.isAvailable ? "Update MinerU" : "Install MinerU") {
                                viewModel.installManagedMinerU()
                            }
                            .buttonStyle(.borderedProminent)
                            .disabled(viewModel.isLocalSetupBusy || viewModel.isRefreshingMinerU)
                        }
                    }
                    if viewModel.isInstallingMinerU {
                        setupProgress(viewModel.minerUInstallProgress, label: "MinerU setup")
                        Text(viewModel.minerUInstallStatus)
                            .font(.callout)
                            .foregroundStyle(.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if let error = viewModel.minerUInstallError {
                        setupError(error)
                    }
                }
            }
            Text(parserDescription)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var parserDescription: String {
        switch viewModel.settings.pdfExtractionMode {
        case .minerUOnly:
            return "MinerU only is selected. To open PDFs without MinerU, change the parser in Settings → Parsing."
        case .pdfKitOnly:
            return "PDFKit currently opens the original pages and extracts selectable text. Installing or updating MinerU here makes it the preferred parser."
        case .minerUPreferred:
            return "MinerU is optional. Without it, built-in PDFKit shows the original pages and extracts selectable text. Use Original to check the printed layout."
        }
    }

    private var explanationPage: some View {
        VStack(alignment: .leading, spacing: 16) {
            pageHeading(
                title: "Add an explanation model",
                detail: "This step is optional. You can reuse your translation model. Choosing a model here assigns it to summaries, explanations and quick lookup."
            )
            modelPrerequisite
            ForEach(RecommendedOllamaModel.assistantModels) { model in
                modelCard(model)
            }
        }
    }

    @ViewBuilder
    private var modelPrerequisite: some View {
        if !viewModel.isOllamaReachable {
            Button("Go to Ollama to enable model downloads") { showPage(.ollama) }
                .buttonStyle(.link)
        } else if viewModel.isBusy || viewModel.isSelectionLookupBusy {
            Text("Wait for the current paper task to finish before switching models.")
                .foregroundStyle(.secondary)
        } else if viewModel.settings.aiProvider == .openAI {
            Text("OpenAI is selected. To use these local models, choose Ollama in Settings → Models.")
                .foregroundStyle(.secondary)
        }
    }

    private func modelCard(_ model: RecommendedOllamaModel) -> some View {
        let isDownloading = viewModel.activeModelDownloadID == model.id
        return LocalAIModelCard(
            model: model,
            isInstalled: viewModel.isModelInstalled(model.id),
            isSelected: viewModel.isModelSelected(model),
            isDownloading: isDownloading,
            isDisabled: !viewModel.isOllamaReachable || viewModel.isBusy || viewModel.isSelectionLookupBusy ||
                (viewModel.isLocalSetupBusy && !isDownloading),
            progress: isDownloading ? viewModel.modelDownloadProgress : nil,
            status: viewModel.modelDownloadStatus,
            error: viewModel.lastModelDownloadID == model.id ? viewModel.modelDownloadError : nil,
            onAction: { viewModel.pullOrUseModel(model) },
            onCancel: viewModel.cancelModelPull
        )
    }

    private var readyPage: some View {
        VStack(alignment: .leading, spacing: 20) {
            pageHeading(
                title: "Local setup summary",
                detail: "Select a row to review it. You can reopen this guide from PaperBridge → PaperBridge Getting Started."
            )
            SurfaceCard(contentPadding: 16) {
                VStack(spacing: 4) {
                    ForEach([Page.ollama, .translation, .minerU, .explanation]) { item in
                        Button {
                            showPage(item)
                        } label: {
                            HStack(spacing: 12) {
                                Text(item.title).fontWeight(.medium)
                                Spacer(minLength: 12)
                                Text(summaryDetail(item))
                                    .foregroundStyle(.secondary)
                                    .multilineTextAlignment(.trailing)
                                    .fixedSize(horizontal: false, vertical: true)
                                Image(systemName: "chevron.right")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            .frame(maxWidth: .infinity, minHeight: 40)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        if item != .explanation { Divider() }
                    }
                }
            }

            Text("Current provider: \(viewModel.settings.aiProvider.displayName). Change the provider and individual models in Settings → Models.")
                .foregroundStyle(PaperBridgeTheme.originalLabel)
        }
    }

    private func summaryDetail(_ item: Page) -> String {
        guard let status = stepStatus(item) else { return item.title }
        switch item {
        case .translation, .explanation:
            let model = item == .translation ? viewModel.settings.translationModel : viewModel.settings.explainModel
            if viewModel.isOllamaReachable, viewModel.isModelInstalled(model), !viewModel.isPullingModel {
                return model
            }
        case .minerU:
            if !viewModel.minerUStatus.isAvailable, !viewModel.isInstallingMinerU,
               viewModel.settings.pdfExtractionMode != .minerUOnly, viewModel.minerUInstallError == nil {
                return "Using built-in PDFKit"
            }
        default: break
        }
        return status.label
    }

    private func pageHeading(title: String, detail: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.system(size: 28, weight: .semibold, design: .serif))
                .foregroundStyle(PaperBridgeTheme.ink)
                .accessibilityAddTraits(.isHeader)
            Text(detail)
                .font(.body)
                .foregroundStyle(PaperBridgeTheme.originalLabel)
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    @ViewBuilder
    private func setupProgress(_ progress: Double?, label: String) -> some View {
        if let progress {
            ProgressView(value: progress)
                .progressViewStyle(.linear)
                .accessibilityLabel(label)
        } else {
            ProgressView()
                .controlSize(.small)
                .accessibilityLabel(label)
        }
    }

    private func setupError(_ error: String) -> some View {
        Label(error, systemImage: "exclamationmark.triangle")
            .font(.callout)
            .foregroundStyle(PaperBridgeTheme.translationInk)
            .fixedSize(horizontal: false, vertical: true)
            .textSelection(.enabled)
    }

    private var footer: some View {
        HStack(spacing: 12) {
            Button(closeTitle) { onFinish(false) }
                .keyboardShortcut(.cancelAction)
                .help(viewModel.isLocalSetupBusy
                      ? "Keep downloading while you read. Check progress in Settings → Local AI."
                      : "Close this guide and go to the reader")
            Spacer()
            if page == .welcome {
                Button("Set up local AI") { showPage(.ollama) }
            } else {
                Button("Back") {
                    if let previous = Page(rawValue: page.rawValue - 1) { showPage(previous) }
                }
            }

            if let next = Page(rawValue: page.rawValue + 1), page != .welcome {
                Button("Open PDF…") { onFinish(true) }
                    .disabled(viewModel.isBusy)
                    .keyboardShortcut("o", modifiers: .command)
                Button("Next") { showPage(next) }
                    .buttonStyle(.borderedProminent)
                    .keyboardShortcut(.defaultAction)
            } else {
                Button("Open PDF…") { onFinish(true) }
                    .buttonStyle(.borderedProminent)
                    .disabled(viewModel.isBusy)
                    .keyboardShortcut(.defaultAction)
            }
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 16)
        .background(PaperBridgeTheme.surface)
    }

    private var closeTitle: String {
        if viewModel.isLocalSetupBusy { return "Continue in background" }
        return viewModel.loadedPaper == nil ? "Close guide" : "Return to reader"
    }

    private var physicalMemoryGB: Int {
        Int((Double(ProcessInfo.processInfo.physicalMemory) / 1_073_741_824).rounded())
    }

    private var suggestedTranslationModel: RecommendedOllamaModel {
        if physicalMemoryGB >= 32 { return RecommendedOllamaModel.translationModels[2] }
        if physicalMemoryGB >= 16 { return RecommendedOllamaModel.translationModels[1] }
        return RecommendedOllamaModel.translationModels[0]
    }
}
