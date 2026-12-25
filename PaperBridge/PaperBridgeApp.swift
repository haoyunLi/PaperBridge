import AppKit
import SwiftUI

final class PaperBridgeAppDelegate: NSObject, NSApplicationDelegate {
    weak var viewModel: PaperReaderViewModel?

    func applicationWillTerminate(_ notification: Notification) {
        viewModel?.flushPendingSaves()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let bundledIcon = Bundle.main
            .url(forResource: "AppIcon", withExtension: "icns")
            .flatMap(NSImage.init(contentsOf:))
        let fallbackIcon = NSImage(named: "BrandMark")

        if let icon = bundledIcon ?? fallbackIcon {
            NSApplication.shared.applicationIconImage = icon
        }
    }
}

@main
struct PaperBridgeApp: App {
    // Increment only when an onboarding change should be shown once to existing users.
    private static let gettingStartedRevision = 2

    @NSApplicationDelegateAdaptor(PaperBridgeAppDelegate.self)
    private var appDelegate
    @AppStorage("completedGettingStartedRevision")
    private var completedGettingStartedRevision = 0
    @StateObject private var viewModel = PaperBridgeApp.makeViewModel()
    @StateObject private var updateController = AppUpdateController()
    @Environment(\.openSettings) private var openSettings
    @State private var isGettingStartedPresented = false

    private static func makeViewModel() -> PaperReaderViewModel {
        #if DEBUG
        let arguments = ProcessInfo.processInfo.arguments
        if let index = arguments.firstIndex(of: "--paperbridge-workspace"), index + 1 < arguments.count {
            let root = URL(fileURLWithPath: arguments[index + 1])
            return PaperReaderViewModel(workspaceStore: WorkspaceStore(rootURL: root),
                                        minerUService: MinerUService(workspaceRoot: root.appendingPathComponent("MinerU")))
        }
        #endif
        return PaperReaderViewModel()
    }

    var body: some Scene {
        WindowGroup("PaperBridge") {
            ContentView(viewModel: viewModel, onShowGettingStarted: { isGettingStartedPresented = true })
                .frame(minWidth: 980, minHeight: 620)
                .onAppear { appDelegate.viewModel = viewModel }
                .onDisappear { viewModel.flushPendingSaves() }
                .sheet(isPresented: $isGettingStartedPresented) {
                    OnboardingView(
                        viewModel: viewModel,
                        onFinish: finishGettingStarted
                    )
                }
                .task {
                    #if DEBUG
                    if ProcessInfo.processInfo.arguments.contains("--paperbridge-workspace") {
                        isGettingStartedPresented = ProcessInfo.processInfo.arguments.contains("--paperbridge-test-welcome")
                        return
                    }
                    #endif
                    if completedGettingStartedRevision < Self.gettingStartedRevision {
                        isGettingStartedPresented = true
                    }
                }
        }
        .defaultSize(width: 1320, height: 820)
        .windowResizability(.contentMinSize)
        .commands {
            CommandGroup(replacing: .newItem) {
                Button("Open PDF...") {
                    viewModel.showImporter()
                }
                .keyboardShortcut("o", modifiers: .command)
                .disabled(viewModel.isBusy)
                Button("Paste Text…", action: viewModel.showPasteSheet)
                    .keyboardShortcut("v", modifiers: [.command, .shift])
                    .disabled(viewModel.isBusy)
            }

            CommandGroup(after: .appInfo) {
                Button("PaperBridge Getting Started…") {
                    isGettingStartedPresented = true
                }

                Button("Check for Updates…") {
                    updateController.checkForUpdates()
                }
                .disabled(!updateController.canCheckForUpdates)
            }

            CommandMenu("Paper") {
                Button("Back to Previous Reading Location", action: viewModel.goBackInReading)
                    .keyboardShortcut("[", modifiers: .command)
                    .disabled(!viewModel.canGoBackInReading)
                Button("Forward in Reading History", action: viewModel.goForwardInReading)
                    .keyboardShortcut("]", modifiers: .command)
                    .disabled(!viewModel.canGoForwardInReading)
                Divider()
                Button("Paper Library", action: viewModel.showLibrary)
                    .keyboardShortcut("l", modifiers: [.command, .shift])
                Button("Saved Terminology") { viewModel.isGlossaryPresented = true }
                Divider()
                Button("Show Overview") {
                    viewModel.workspaceMode = .summary
                }
                .keyboardShortcut("1", modifiers: .command)
                .disabled(viewModel.loadedPaper == nil || viewModel.pendingImport != nil)

                Button("Find in Paper") {
                    viewModel.focusReaderSearch()
                }
                .keyboardShortcut("f", modifiers: .command)
                .disabled(viewModel.loadedPaper == nil || viewModel.pendingImport != nil)

                Button("Run Current Workspace Task") {
                    if viewModel.primarySetupMessage == nil {
                        viewModel.performPrimaryWorkspaceAction()
                    } else if viewModel.settings.aiProvider == .openAI {
                        viewModel.isAISettingsRequested = true
                        openSettings()
                    } else {
                        isGettingStartedPresented = true
                    }
                }
                .keyboardShortcut(.return, modifiers: .command)
                .disabled(!viewModel.canPerformPrimaryWorkspaceAction || viewModel.isPastePresented ||
                          viewModel.isLibraryPresented || viewModel.isParagraphEditorPresented ||
                          viewModel.isGlossaryPresented || isGettingStartedPresented)

                Button("Generate Summary") {
                    viewModel.workspaceMode = .summary
                    viewModel.generateSummaries()
                }
                .disabled(!viewModel.canSummarize)

                Button("Generate Full Translation") {
                    viewModel.workspaceMode = .fullTranslation
                    viewModel.generateConnectedTranslation()
                }
                .disabled(!viewModel.canGenerateConnectedTranslation)

                Divider()

                Button("Export Markdown or Bundle...") {
                    viewModel.prepareMarkdownExport()
                }
                .keyboardShortcut("e", modifiers: [.command, .shift])
                .disabled(!viewModel.canExport)

                Button(viewModel.isInspectorPresented ? "Hide Research Inspector" : "Show Research Inspector",
                       action: viewModel.toggleInspector)
                    .keyboardShortcut("i", modifiers: [.command, .shift])
                    .disabled(viewModel.loadedPaper == nil || viewModel.pendingImport != nil)
            }

            CommandMenu("Selection") {
                Button("Edit Selection Note", action: viewModel.editSelectionNote)
                    .keyboardShortcut("n", modifiers: [.command, .shift])
                    .disabled(viewModel.activeTextSelection == nil || viewModel.pendingImport != nil)

                Button("Undo Highlight or Note Change") {
                    viewModel.undoAnnotationChange()
                }
                .disabled(!viewModel.canUndoAnnotationChange)

                Button("Translate Selection") {
                    viewModel.translateTextSelection()
                }
                .keyboardShortcut("t", modifiers: [.command, .shift])
                .disabled(!viewModel.canLookupSelection)

                Button("Explain Selection") {
                    viewModel.explainTextSelection()
                }
                .keyboardShortcut("e", modifiers: [.command, .option])
                .disabled(!viewModel.canLookupSelection)

                Button("Highlight Selection") {
                    viewModel.applyHighlight(.amber)
                }
                .keyboardShortcut("h", modifiers: [.command, .shift])
                .disabled(viewModel.activeTextSelection == nil || viewModel.pendingImport != nil)
            }
        }

        Settings {
            SettingsView(
                viewModel: viewModel,
                updateController: updateController,
                onShowGettingStarted: {
                    isGettingStartedPresented = true
                }
            )
        }
    }

    private func finishGettingStarted(openPDF: Bool) {
        #if DEBUG
        if !ProcessInfo.processInfo.arguments.contains("--paperbridge-workspace") {
            completedGettingStartedRevision = Self.gettingStartedRevision
        }
        #else
        completedGettingStartedRevision = Self.gettingStartedRevision
        #endif
        isGettingStartedPresented = false

        guard openPDF else { return }
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(250))
            viewModel.showImporter()
        }
    }
}
