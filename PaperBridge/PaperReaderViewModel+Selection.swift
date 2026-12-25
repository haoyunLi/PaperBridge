import Foundation

extension PaperReaderViewModel {
    var selectionTargetLanguage: ReaderLanguage {
        activeTextSelection?.side == .translation ? settings.sourceLanguage : settings.targetLanguage
    }

    var canLookupSelection: Bool {
        pendingImport == nil && activeTextSelection != nil && !isSelectionLookupBusy
    }

    var activeSelectionAnnotation: PaperAnnotation? {
        guard let selection = activeTextSelection else { return nil }
        return annotations.first {
            $0.needsReview != true && $0.resolvedScope == selection.scope &&
                $0.paragraphID == selection.paragraphID &&
                $0.side == selection.side &&
                $0.locator == selection.locator &&
                $0.pdfAnchors == selection.pdfAnchors &&
                $0.rangeLocation == selection.rangeLocation &&
                $0.rangeLength == selection.rangeLength &&
                $0.quote == selection.text
        }
    }

    func annotations(for paragraphID: Int, side: ReaderTextSide) -> [PaperAnnotation] {
        annotations.filter {
            $0.needsReview != true && $0.resolvedScope == .reader &&
                $0.paragraphID == paragraphID &&
                $0.side == side
        }
    }

    func annotations(
        for scope: TextSelectionScope,
        side: ReaderTextSide? = nil
    ) -> [PaperAnnotation] {
        annotations.filter { annotation in
            annotation.needsReview != true && annotation.resolvedScope == scope &&
                (side == nil || annotation.side == side)
        }
    }

    func captureTextSelection(_ selection: ReaderTextSelection) {
        guard pendingImport == nil else { return }
        let trimmed = selection.text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }

        if activeTextSelection != selection {
            finishNoteEditing()
            selectionTask?.cancel()
            selectionTask = nil
            selectionRunID = nil
            isSelectionLookupBusy = false
            selectionLookupError = nil
            selectionLookupStatus = ""
            selectionTranslation = ""
            selectionExplanation = ""
        }

        activeTextSelection = selection
        if selection.scope == .reader {
            selectedParagraphID = selection.paragraphID
        }
        if !isInspectorPresented { isQuickLookupPresented = true }
        restoreSelectionLookupCache(for: selection)
    }

    func clearTextSelection() {
        finishNoteEditing()
        isQuickLookupPresented = false
        selectionTask?.cancel()
        selectionTask = nil
        selectionRunID = nil
        activeTextSelection = nil
        selectionTranslation = ""
        selectionExplanation = ""
        selectionLookupStatus = ""
        selectionLookupError = nil
        isSelectionLookupBusy = false
    }

    func selectParagraphForExplanation(_ paragraphID: Int) {
        clearTextSelection()
        selectedParagraphID = paragraphID
        isInspectorPresented = true
    }

    func translateTextSelection() {
        guard pendingImport == nil else { return }
        if !isInspectorPresented { isQuickLookupPresented = true }
        runSelectionLookup(.translation)
    }

    func explainTextSelection() {
        guard pendingImport == nil else { return }
        if !isInspectorPresented { isQuickLookupPresented = true }
        runSelectionLookup(.explanation)
    }

    func cancelSelectionLookup() {
        selectionTask?.cancel()
        selectionTask = nil
        selectionRunID = nil
        isSelectionLookupBusy = false
        selectionLookupStatus = "Quick lookup cancelled."
    }

    func applyHighlight(_ color: PaperHighlightColor) {
        guard pendingImport == nil else { return }
        guard let selection = activeTextSelection else { return }
        recordAnnotationUndo()

        if let index = annotationIndex(for: selection) {
            annotations[index].highlightColor = color
        } else {
            annotations.append(
                PaperAnnotation(
                    paragraphID: selection.paragraphID,
                    side: selection.side,
                    quote: selection.text,
                    rangeLocation: selection.rangeLocation,
                    rangeLength: selection.rangeLength,
                    scope: selection.scope,
                    context: selection.context,
                    locator: selection.locator,
                    pdfAnchors: selection.pdfAnchors,
                    highlightColor: color
                )
            )
        }
        persistWorkspace()
    }

    func saveSelectionNote(_ note: String) {
        guard let selection = activeTextSelection else { return }
        let trimmed = note.trimmingCharacters(in: .whitespacesAndNewlines)
        recordAnnotationUndo()

        if let index = annotationIndex(for: selection) {
            annotations[index].note = trimmed
            if annotations[index].highlightColor == nil && trimmed.isEmpty {
                annotations.remove(at: index)
            }
        } else if !trimmed.isEmpty {
            annotations.append(
                PaperAnnotation(
                    paragraphID: selection.paragraphID,
                    side: selection.side,
                    quote: selection.text,
                    rangeLocation: selection.rangeLocation,
                    rangeLength: selection.rangeLength,
                    scope: selection.scope,
                    context: selection.context,
                    locator: selection.locator,
                    pdfAnchors: selection.pdfAnchors,
                    note: trimmed
                )
            )
        }
        persistWorkspace()
    }

    func noteText(for selection: ReaderTextSelection) -> String {
        guard let index = annotationIndex(for: selection) else { return "" }
        return annotations[index].note
    }

    func updateSelectionNote(_ note: String, for selection: ReaderTextSelection, paperChecksum: String?) {
        // A late editor callback must never attach text to a newly selected passage or paper.
        guard paperChecksum != nil, loadedPaper?.checksum == paperChecksum,
              activeTextSelection == selection, noteText(for: selection) != note else { return }
        if noteEditingIdentity != selection.identity {
            recordAnnotationUndo()
            noteEditingIdentity = selection.identity
        }
        if let index = annotationIndex(for: selection) {
            annotations[index].note = note
            if note.isEmpty && annotations[index].highlightColor == nil { annotations.remove(at: index) }
        } else if !note.isEmpty {
            annotations.append(PaperAnnotation(
                paragraphID: selection.paragraphID, side: selection.side, quote: selection.text,
                rangeLocation: selection.rangeLocation, rangeLength: selection.rangeLength,
                scope: selection.scope, context: selection.context, locator: selection.locator,
                pdfAnchors: selection.pdfAnchors, note: note
            ))
        }
        isNoteSavePending = true
        noteSaveTask?.cancel()
        noteSaveTask = Task { [weak self] in
            do {
                try await Task.sleep(for: .milliseconds(350))
                try Task.checkCancellation()
                self?.persistWorkspace()
            } catch {}
        }
    }

    func finishNoteEditing() {
        noteEditingIdentity = nil
        if isNoteSavePending { persistWorkspace() }
    }

    func removeSelectionHighlight() {
        guard pendingImport == nil, let selection = activeTextSelection,
              let index = annotationIndex(for: selection), annotations[index].highlightColor != nil else {
            return
        }
        recordAnnotationUndo()
        annotations[index].highlightColor = nil
        if annotations[index].note.isEmpty { annotations.remove(at: index) }
        persistWorkspace()
    }

    var canUndoAnnotationChange: Bool { pendingImport == nil && !annotationUndoStack.isEmpty }

    private func recordAnnotationUndo() {
        noteEditingIdentity = nil
        annotationUndoStack.append(annotations)
        if annotationUndoStack.count > 20 { annotationUndoStack.removeFirst() }
    }

    func undoAnnotationChange() {
        guard pendingImport == nil else { return }
        noteEditingIdentity = nil
        guard let previous = annotationUndoStack.popLast() else { return }
        annotations = previous
        persistWorkspace()
    }

    func activateAnnotation(_ annotation: PaperAnnotation) {
        guard annotation.needsReview != true else {
            statusMessage = "This note is preserved, but its source changed. Compare the saved quote with the original before highlighting it again."
            return
        }
        let scope = annotation.resolvedScope
        if scope == .reader {
            guard let paragraph = paragraphResults.first(where: { $0.id == annotation.paragraphID }) else {
                reportAnnotationNavigationFailure()
                return
            }

            let context = annotation.side == .original
                ? paragraph.original
                : paragraph.translation
            guard let range = annotation.resolvedRange(in: context) else {
                navigateToParagraph(annotation.paragraphID)
                reportAnnotationNavigationFailure()
                return
            }

            navigateToParagraph(annotation.paragraphID)
            if (annotation.side == .original && displayMode == .translationOnly) ||
                (annotation.side == .translation && displayMode == .sourceOnly) {
                displayMode = .bilingual
            }
            captureTextSelection(
                ReaderTextSelection(
                    paragraphID: annotation.paragraphID,
                    side: annotation.side,
                    text: (context as NSString).substring(with: range),
                    context: context,
                    rangeLocation: range.location,
                    rangeLength: range.length
                )
            )
            annotationNavigationRequest = AnnotationNavigationRequest(annotation: annotation)
            return
        }

        let context = annotation.context?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false
            ? annotation.context ?? annotation.quote
            : annotation.quote
        let range: NSRange
        if let first = annotation.pdfAnchors?.first {
            // Multi-page quotes use the entire quote as context, but their identity
            // remains the first page's range. Keep edits attached to that note.
            range = NSRange(location: first.location, length: first.length)
        } else if let resolved = annotation.resolvedRange(in: context) {
            range = resolved
        } else {
            reportAnnotationNavigationFailure()
            return
        }

        recordReadingJump()
        workspaceMode = scope.workspaceMode
        if scope == .paper {
            // A web anchor must reopen the structured view, not the source PDF renderer.
            displayMode = annotation.locator?.hasPrefix("pdf-page-") == true
                ? .sourceOnly : .bilingual
        }

        captureTextSelection(
            ReaderTextSelection(
                scope: scope,
                paragraphID: annotation.paragraphID,
                side: annotation.side,
                text: annotation.quote,
                context: context,
                rangeLocation: range.location,
                rangeLength: range.length,
                locator: annotation.locator,
                pdfAnchors: annotation.pdfAnchors
            )
        )
        annotationNavigationRequest = AnnotationNavigationRequest(annotation: annotation)
    }

    func removeAnnotation(id: UUID) {
        guard annotations.contains(where: { $0.id == id }) else { return }
        recordAnnotationUndo()
        annotations.removeAll { $0.id == id }
        persistWorkspace()
    }

    func reportAnnotationNavigationFailure() {
        selectionLookupError = "This passage could not be located uniquely. The document may have changed; your saved note is still available."
    }

    private enum SelectionLookupAction: String {
        case translation
        case explanation
    }

    private func runSelectionLookup(_ action: SelectionLookupAction) {
        guard pendingImport == nil else { return }
        guard let paper = loadedPaper,
              let selection = activeTextSelection else {
            return
        }

        selectionTask?.cancel()
        let runID = UUID()
        selectionRunID = runID
        selectionExplanationRunID = action == .explanation ? runID : nil
        selectionLookupError = nil
        isSelectionLookupBusy = true

        let settings = settings
        let explanationLanguage = explanationLanguage
        let from = selection.side == .original ? settings.sourceLanguage : settings.targetLanguage
        let to = selection.side == .original ? settings.targetLanguage : settings.sourceLanguage
        let terms = action == .translation ? terminologyPrompt(for: selection.text, from: from, to: to) : ""
        let cacheKey = selectionLookupCacheKey(
            for: selection,
            action: action,
            paperChecksum: paper.checksum,
            settings: settings,
            explanationLanguage: explanationLanguage,
            terms: terms
        )

        if let cached = selectionLookupCache[cacheKey] {
            if action == .translation {
                selectionTranslation = cached
            } else {
                selectionExplanation = cached
            }
            selectionLookupStatus = "Using cached quick lookup."
            isSelectionLookupBusy = false
            selectionTask = nil
            selectionRunID = nil
            return
        }

        selectionTask = Task { [weak self] in
            guard let self else { return }

            do {
                try Task.checkCancellation()
                guard action != .explanation || self.explanationLanguage == explanationLanguage else {
                    throw CancellationError()
                }
                let context = self.selectionContext(selection, action: action)
                let result: String

                switch action {
                case .translation:
                    if from == to {
                        result = selection.text
                    } else {
                        self.selectionLookupStatus = "Translating selection..."
                        try await self.ensureAIModelAvailable(
                            settings: settings,
                            model: settings.activeQuickLookupModel
                        )
                        let firstPass = try await self.generateAI(
                            settings: settings,
                            model: settings.activeQuickLookupModel,
                            prompt: PromptLibrary.selectionTranslationPrompt(
                                selection: selection.text,
                                context: context,
                                from: from,
                                to: to
                            ),
                            systemPrompt: self.translationInstructions(settings: settings, targetLanguage: to, selection: true) + terms
                        )

                        if self.exceedsSelection(firstPass, selection: selection.text, context: context) {
                            // Never issue an extra billable request without a new user action.
                            if settings.aiProvider == .openAI { throw AISetupError.selectionTooLong }
                            self.selectionLookupStatus = "Refining exact selection..."
                            result = try await self.generateAI(
                                settings: settings,
                                model: settings.activeQuickLookupModel,
                                prompt: PromptLibrary.strictSelectionTranslationPrompt(
                                    selection: selection.text,
                                    from: from,
                                    to: to
                                ),
                                systemPrompt: self.translationInstructions(settings: settings, targetLanguage: to, selection: true) + terms
                            )
                            guard !self.exceedsSelection(result, selection: selection.text, context: context)
                            else { throw AISetupError.selectionTooLong }
                        } else {
                            result = firstPass
                        }
                    }

                case .explanation:
                    self.selectionLookupStatus = "Explaining selection..."
                    try await self.ensureAIModelAvailable(
                        settings: settings,
                        model: settings.activeQuickLookupModel
                    )
                    result = try await self.generateAI(
                        settings: settings,
                        model: settings.activeQuickLookupModel,
                        prompt: PromptLibrary.selectionExplanationPrompt(
                            selection: selection.text,
                            context: context,
                            language: explanationLanguage
                        ),
                        systemPrompt: PromptLibrary.explainSystemPrompt
                    )
                }

                try Task.checkCancellation()
                guard self.activeTextSelection == selection, self.selectionRunID == runID else { return }

                guard action != .explanation || self.explanationLanguage == explanationLanguage else {
                    throw CancellationError()
                }
                self.selectionLookupCache[cacheKey] = result
                if action == .translation {
                    self.selectionTranslation = result
                    self.selectionLookupStatus = "Selection translated."
                } else {
                    self.selectionExplanation = result
                    self.selectionLookupStatus = "Selection explained."
                }
                self.isSelectionLookupBusy = false
                self.selectionTask = nil
                self.selectionRunID = nil
            } catch {
                guard self.activeTextSelection == selection, self.selectionRunID == runID else { return }
                if !Task.isCancelled, !(error is CancellationError),
                   action != .explanation || self.explanationLanguage == explanationLanguage {
                    self.selectionLookupError = error.localizedDescription
                }
                self.selectionLookupStatus = ""
                self.isSelectionLookupBusy = false
                self.selectionTask = nil
                self.selectionRunID = nil
            }
        }
    }

    func restoreSelectionLookupCache(for selection: ReaderTextSelection) {
        guard let paper = loadedPaper else { return }

        let translationKey = selectionLookupCacheKey(
            for: selection,
            action: .translation,
            paperChecksum: paper.checksum,
            settings: settings,
            explanationLanguage: explanationLanguage,
            terms: terminologyPrompt(for: selection.text,
                from: selection.side == .original ? settings.sourceLanguage : settings.targetLanguage,
                to: selection.side == .original ? settings.targetLanguage : settings.sourceLanguage)
        )
        selectionTranslation = selectionLookupCache[translationKey] ?? ""
        restoreSelectionExplanation(for: selection)
    }

    func restoreSelectionExplanation(for selection: ReaderTextSelection) {
        guard let paper = loadedPaper else { return }
        let explanationKey = selectionLookupCacheKey(
            for: selection,
            action: .explanation,
            paperChecksum: paper.checksum,
            settings: settings,
            explanationLanguage: explanationLanguage
        )

        selectionExplanation = selectionLookupCache[explanationKey] ?? ""
    }

    private func selectionLookupCacheKey(
        for selection: ReaderTextSelection,
        action: SelectionLookupAction,
        paperChecksum: String,
        settings: AppSettings,
        explanationLanguage: ReaderLanguage,
        terms: String = ""
    ) -> String {
        // Only key on inputs that reach this particular prompt. A language change
        // for explanations must not invalidate a paid translation, or vice versa.
        var parts = [paperChecksum, action.rawValue, settings.aiProvider.rawValue,
                     settings.activeQuickLookupModel, selection.identity,
                     selectionContext(selection, action: action)]
        switch action {
        case .translation:
            parts += [settings.aiCacheNamespace, settings.sourceLanguage.rawValue,
                      settings.targetLanguage.rawValue, SelectionTranslationPolicy.cacheVersion, terms]
        case .explanation:
            if settings.aiProvider == .ollama { parts.append(settings.ollamaBaseURL) }
            parts.append(explanationLanguage.rawValue)
        }
        return Hashing.sha256(parts.joined(separator: "|"))
    }

    private func exceedsSelection(_ output: String, selection: String, context: String) -> Bool {
        if SelectionTranslationPolicy.isLikelyOverexpanded(output: output, comparedTo: selection) { return true }
        let reference = context.trimmingCharacters(in: .whitespacesAndNewlines)
        let selected = selection.trimmingCharacters(in: .whitespacesAndNewlines)
        if reference != selected && output.trimmingCharacters(in: .whitespacesAndNewlines) == reference {
            return true
        }
        return ["<<<PAPERBRIDGE_CONTEXT_DO_NOT_TRANSLATE>>>", "<<<PAPERBRIDGE_SELECTION_TRANSLATE_ONLY>>>",
                "<<<END_PAPERBRIDGE_SELECTION>>>", "<<<END_PAPERBRIDGE_CONTEXT>>>"].contains {
            output.contains($0) && !selection.contains($0)
        }
    }

    private func selectionContext(_ selection: ReaderTextSelection, action: SelectionLookupAction) -> String {
        let context = selection.context as NSString
        let limit = action == .translation ? 600 : 2400
        guard context.length > limit else { return selection.context }
        // AppKit, PDFKit and the web bridge report UTF-16 offsets. A first-match
        // search would give a repeated term the wrong meaning in a long document.
        let location = selection.rangeLocation
        let length = selection.rangeLength
        guard location >= 0, location <= context.length,
              length > 0, length < limit, length <= context.length - location,
              context.substring(with: NSRange(location: location, length: length)) == selection.text
        else { return selection.text }
        let start = min(context.length - limit, max(0, location - (limit - length) / 2))
        let range = context.rangeOfComposedCharacterSequences(for: NSRange(location: start, length: limit))
        return context.substring(with: range)
    }

    private func annotationIndex(for selection: ReaderTextSelection) -> Int? {
        annotations.firstIndex {
            $0.needsReview != true && $0.resolvedScope == selection.scope &&
                $0.paragraphID == selection.paragraphID &&
                $0.side == selection.side &&
                $0.locator == selection.locator &&
                $0.pdfAnchors == selection.pdfAnchors &&
                $0.rangeLocation == selection.rangeLocation &&
                $0.rangeLength == selection.rangeLength &&
                $0.quote == selection.text
        }
    }
}
