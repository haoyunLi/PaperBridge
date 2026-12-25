import SwiftUI

struct LocalAIModelCard: View {
    let model: RecommendedOllamaModel
    let isInstalled: Bool
    let isSelected: Bool
    let isDownloading: Bool
    let isDisabled: Bool
    let progress: Double?
    let status: String
    let error: String?
    let onAction: () -> Void
    let onCancel: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 7) {
                        Text(model.title)
                            .font(.headline)

                        Text(model.badge)
                            .font(.callout)
                            .foregroundStyle(PaperBridgeTheme.originalLabel)

                        if isSelected {
                            Label("In use", systemImage: "checkmark.circle.fill")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(PaperBridgeTheme.success)
                        } else if isInstalled {
                            Label("Installed", systemImage: "checkmark.circle")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.secondary)
                        }
                    }

                    Text(model.id)
                        .font(.system(.caption, design: .monospaced))
                        .foregroundStyle(.secondary)
                }

                Spacer(minLength: 8)

                if isDownloading {
                    Button("Cancel download", action: onCancel)
                } else if !isSelected {
                    Button(action: onAction) {
                        Label(actionTitle, systemImage: actionIcon)
                    }
                    .buttonStyle(.bordered)
                    .disabled(isDisabled)
                    .accessibilityLabel("\(actionTitle) \(model.title)")
                }
            }

            Text(model.detail)
                .font(.callout)
                .foregroundStyle(PaperBridgeTheme.ink)
                .fixedSize(horizontal: false, vertical: true)

            HStack(spacing: 16) {
                Label(model.downloadSize, systemImage: "internaldrive")
                Label(model.macGuidance, systemImage: "memorychip")
            }
            .font(.caption)
            .foregroundStyle(.secondary)

            if isDownloading {
                if let progress {
                    ProgressView(value: progress)
                        .progressViewStyle(.linear)
                } else {
                    ProgressView()
                        .controlSize(.small)
                }

                Text(status)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }

            if let error {
                Label(error, systemImage: "exclamationmark.triangle.fill")
                    .font(.caption)
                    .foregroundStyle(.orange)
                    .fixedSize(horizontal: false, vertical: true)
                    .textSelection(.enabled)
            }
        }
        .padding(16)
        .background(
            PaperBridgeTheme.surface,
            in: RoundedRectangle(cornerRadius: 12, style: .continuous)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .strokeBorder(isSelected ? PaperBridgeTheme.success : PaperBridgeTheme.border)
        )
    }

    private var actionTitle: String {
        if isInstalled { return "Use Model" }
        return "Download"
    }

    private var actionIcon: String {
        if isInstalled { return "checkmark.circle" }
        return "arrow.down.circle.fill"
    }
}
