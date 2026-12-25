import AppKit
import SwiftUI

struct SelectableAcademicText: NSViewRepresentable {
    @Environment(\.readingAppearance) private var readingAppearance
    let text: String
    let paragraphID: Int
    let side: ReaderTextSide
    let annotations: [PaperAnnotation]
    var searchQuery = ""
    var font = SelectableAcademicText.readingFont(size: 16)

    static func readingFont(size: CGFloat, weight: NSFont.Weight = .regular) -> NSFont {
        let system = NSFont.systemFont(ofSize: size, weight: weight)
        guard let descriptor = system.fontDescriptor.withDesign(.serif) else { return system }
        return NSFont(descriptor: descriptor, size: size) ?? system
    }
    var textColor = NSColor.labelColor
    var lineSpacing: CGFloat = 5
    var scope: TextSelectionScope = .reader
    var locator: String?
    var navigationRequest: AnnotationNavigationRequest?
    var onNavigationFailure: (() -> Void)?
    let onSelection: (ReaderTextSelection) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(parent: self)
    }

    func makeNSView(context: Context) -> IntrinsicTextView {
        let textStorage = NSTextStorage()
        let layoutManager = NSLayoutManager()
        let textContainer = NSTextContainer(
            containerSize: NSSize(width: 0, height: CGFloat.greatestFiniteMagnitude)
        )
        textContainer.widthTracksTextView = true
        textContainer.lineFragmentPadding = 0
        layoutManager.addTextContainer(textContainer)
        textStorage.addLayoutManager(layoutManager)

        let textView = IntrinsicTextView(frame: .zero, textContainer: textContainer)
        textView.delegate = context.coordinator
        textView.drawsBackground = false
        textView.isEditable = false
        textView.isSelectable = true
        textView.isRichText = true
        textView.allowsUndo = false
        textView.isHorizontallyResizable = false
        textView.isVerticallyResizable = true
        textView.autoresizingMask = [NSView.AutoresizingMask.width]
        textView.textContainerInset = NSSize.zero
        textView.setContentCompressionResistancePriority(
            NSLayoutConstraint.Priority.required,
            for: NSLayoutConstraint.Orientation.vertical
        )
        textView.setContentHuggingPriority(
            NSLayoutConstraint.Priority.required,
            for: NSLayoutConstraint.Orientation.vertical
        )
        textView.setAccessibilityLabel(
            side == .original ? "Original paragraph" : "Translated paragraph"
        )
        return textView
    }

    func updateNSView(_ textView: IntrinsicTextView, context: Context) {
        context.coordinator.parent = self
        defer { context.coordinator.navigateIfNeeded(in: textView) }
        let appearance = readingAppearance?.clamped
        let font = appearance.map {
            NSFont(descriptor: self.font.fontDescriptor, size: max(13, $0.fontSize + self.font.pointSize - 16)) ?? self.font
        } ?? self.font
        let lineSpacing = appearance.map { CGFloat($0.lineSpacing) } ?? self.lineSpacing

        var hasher = Hasher()
        hasher.combine(text)
        hasher.combine(annotations)
        hasher.combine(searchQuery)
        hasher.combine(font.fontName)
        hasher.combine(font.pointSize)
        hasher.combine(lineSpacing)
        let contentSignature = hasher.finalize()

        guard textView.contentSignature != contentSignature else { return }

        let paragraphStyle = NSMutableParagraphStyle()
        paragraphStyle.lineSpacing = lineSpacing
        paragraphStyle.paragraphSpacing = 0

        let attributedText = NSMutableAttributedString(
            string: text,
            attributes: [
                .font: font,
                .foregroundColor: textColor,
                .paragraphStyle: paragraphStyle
            ]
        )

        // Ephemeral search marks go below saved annotations and never change the source text.
        Self.emphasizeMatches(in: attributedText, query: searchQuery)
        for annotation in annotations {
            guard let range = annotation.resolvedRange(in: text),
                  NSMaxRange(range) <= attributedText.length else {
                continue
            }

            if let highlightColor = annotation.highlightColor {
                attributedText.addAttribute(
                    .backgroundColor,
                    value: highlightColor.nsColor,
                    range: range
                )
            }

            if !annotation.note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                attributedText.addAttributes(
                    [
                        .underlineStyle: NSUnderlineStyle.single.rawValue,
                        .underlineColor: PaperBridgeTheme.accentNSColor
                    ],
                    range: range
                )
            }
        }

        let previousSelection = textView.string == text ? textView.selectedRange() : NSRange(location: 0, length: 0)
        context.coordinator.isApplyingContent = true
        textView.textStorage?.setAttributedString(attributedText)
        if NSMaxRange(previousSelection) <= attributedText.length {
            textView.setSelectedRange(previousSelection)
        }
        textView.contentSignature = contentSignature
        context.coordinator.isApplyingContent = false
        textView.invalidateIntrinsicContentSize()
    }

    static func emphasizeMatches(in text: NSMutableAttributedString, query: String) {
        guard !query.isEmpty else { return }
        let source = text.string as NSString
        var start = 0
        while start < source.length {
            let range = source.range(of: query, options: .caseInsensitive,
                                     range: NSRange(location: start, length: source.length - start),
                                     locale: .current)
            guard range.location != NSNotFound, range.length > 0 else { break }
            text.addAttributes([
                .backgroundColor: NSColor(PaperBridgeTheme.warning).withAlphaComponent(0.25),
                .underlineStyle: NSUnderlineStyle.thick.rawValue,
                .underlineColor: NSColor(PaperBridgeTheme.accent)
            ], range: range)
            start = NSMaxRange(range)
        }
    }

    final class Coordinator: NSObject, NSTextViewDelegate {
        var parent: SelectableAcademicText
        var isApplyingContent = false
        var lastNavigationID: UUID?

        init(parent: SelectableAcademicText) {
            self.parent = parent
        }

        func navigateIfNeeded(in textView: NSTextView) {
            guard let request = parent.navigationRequest, request.id != lastNavigationID,
                  request.annotation.resolvedScope == parent.scope,
                  request.annotation.side == parent.side,
                  request.annotation.paragraphID == parent.paragraphID,
                  request.annotation.locator == parent.locator else { return }
            lastNavigationID = request.id
            DispatchQueue.main.async { [weak self, weak textView] in
                guard let self, let textView, self.lastNavigationID == request.id,
                      self.parent.navigationRequest?.id == request.id else { return }
                guard let range = request.annotation.resolvedRange(in: self.parent.text) else {
                    self.parent.onNavigationFailure?()
                    return
                }
                self.isApplyingContent = true
                textView.setSelectedRange(range)
                textView.scrollRangeToVisible(range)
                self.isApplyingContent = false
            }
        }

        func textViewDidChangeSelection(_ notification: Notification) {
            guard !isApplyingContent,
                  let textView = notification.object as? NSTextView else {
                return
            }

            let range = textView.selectedRange()
            let nsText = parent.text as NSString
            guard range.location != NSNotFound,
                  range.length > 0,
                  NSMaxRange(range) <= nsText.length else {
                return
            }

            let selectedText = nsText.substring(with: range)
            guard !selectedText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                return
            }

            parent.onSelection(
                ReaderTextSelection(
                    scope: parent.scope,
                    paragraphID: parent.paragraphID,
                    side: parent.side,
                    text: selectedText,
                    context: parent.text,
                    rangeLocation: range.location,
                    rangeLength: range.length,
                    locator: parent.locator
                )
            )
        }
    }
}

final class IntrinsicTextView: NSTextView {
    var contentSignature = 0
    private var measuredWidth: CGFloat = 0

    override var intrinsicContentSize: NSSize {
        guard let layoutManager, let textContainer else {
            return NSSize(width: NSView.noIntrinsicMetric, height: 1)
        }

        layoutManager.ensureLayout(for: textContainer)
        let usedRect = layoutManager.usedRect(for: textContainer)
        return NSSize(
            width: NSView.noIntrinsicMetric,
            height: max(1, ceil(usedRect.height + textContainerInset.height * 2))
        )
    }

    override func setFrameSize(_ newSize: NSSize) {
        super.setFrameSize(newSize)
        if abs(newSize.width - measuredWidth) > 0.5 {
            measuredWidth = newSize.width
            invalidateIntrinsicContentSize()
        }
    }
}

extension PaperHighlightColor {
    var nsColor: NSColor {
        switch self {
        case .amber:
            return NSColor(
                srgbRed: 0.941,
                green: 0.627,
                blue: 0.149,
                alpha: 0.30
            )
        case .teal:
            return NSColor(
                srgbRed: 0.039,
                green: 0.349,
                blue: 0.839,
                alpha: 0.24
            )
        case .coral:
            return NSColor(
                srgbRed: 0.910,
                green: 0.286,
                blue: 0.243,
                alpha: 0.24
            )
        }
    }

    var color: Color {
        Color(nsColor: nsColor.withAlphaComponent(1))
    }
}
