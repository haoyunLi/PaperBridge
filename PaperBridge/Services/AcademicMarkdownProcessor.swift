import Foundation

enum AcademicMarkdownError: LocalizedError {
    case protectedTokenChanged(String)

    var errorDescription: String? {
        switch self {
        case .protectedTokenChanged(let token):
            return "The translation model changed a protected formula, image, URL, or code token (\(token)). The paragraph was left unchanged."
        }
    }
}

struct ProtectedMarkdownPayload {
    let text: String
    let replacements: [String: String]
}

enum AcademicMarkdownProcessor {
    static func parse(_ markdown: String) -> [PaperMarkdownSegment] {
        let normalized = markdown
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
        let lines = normalized.components(separatedBy: "\n")
        var segments: [PaperMarkdownSegment] = []
        var index = 0

        func append(kind: MarkdownSegmentKind, source: String, analysisText: String? = nil) {
            let cleanedAnalysis = analysisText?
                .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
                .trimmingCharacters(in: .whitespacesAndNewlines)
            segments.append(
                PaperMarkdownSegment(
                    id: segments.count + 1,
                    kind: kind,
                    source: source,
                    analysisText: cleanedAnalysis?.isEmpty == false ? cleanedAnalysis : nil,
                    paragraphID: nil,
                    isReference: false
                )
            )
        }

        while index < lines.count {
            let line = lines[index]
            let trimmed = line.trimmingCharacters(in: .whitespaces)

            if trimmed.isEmpty {
                var blankCount = 0
                while index < lines.count,
                      lines[index].trimmingCharacters(in: .whitespaces).isEmpty {
                    blankCount += 1
                    index += 1
                }
                append(kind: .separator, source: String(repeating: "\n", count: max(blankCount + 1, 2)))
                continue
            }

            if isFenceStart(trimmed) {
                let marker = trimmed.hasPrefix("~~~") ? "~~~" : "```"
                let start = index
                index += 1
                while index < lines.count {
                    let candidate = lines[index].trimmingCharacters(in: .whitespaces)
                    index += 1
                    if candidate.hasPrefix(marker) { break }
                }
                append(kind: .code, source: lines[start..<index].joined(separator: "\n"))
                continue
            }

            if isDisplayFormulaStart(trimmed) {
                let start = index
                let terminator = trimmed.hasPrefix("\\[") ? "\\]" : "$$"
                index += 1
                if !containsFormulaTerminator(trimmed, terminator: terminator) {
                    while index < lines.count {
                        let candidate = lines[index].trimmingCharacters(in: .whitespaces)
                        index += 1
                        if candidate.contains(terminator) { break }
                    }
                }
                append(kind: .formula, source: lines[start..<index].joined(separator: "\n"))
                continue
            }

            if let htmlTerminator = htmlBlockTerminator(for: trimmed) {
                let start = index
                index += 1
                if trimmed.range(of: htmlTerminator, options: .caseInsensitive) == nil {
                    while index < lines.count {
                        let candidate = lines[index]
                        index += 1
                        if candidate.range(of: htmlTerminator, options: .caseInsensitive) != nil { break }
                    }
                }
                let source = lines[start..<index].joined(separator: "\n")
                append(
                    kind: trimmed.lowercased().hasPrefix("<table") ? .table : .rawHTML,
                    source: source
                )
                continue
            }

            if isImageOnlyLine(trimmed) {
                append(kind: .image, source: line)
                index += 1
                continue
            }

            if isMarkdownTableStart(lines: lines, index: index) {
                let start = index
                index += 2
                while index < lines.count,
                      !lines[index].trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                      lines[index].contains("|") {
                    index += 1
                }
                append(kind: .table, source: lines[start..<index].joined(separator: "\n"))
                continue
            }

            if trimmed.range(of: #"^#{1,6}\s+"#, options: .regularExpression) != nil {
                append(kind: .heading, source: line, analysisText: plainText(from: line))
                index += 1
                continue
            }

            if trimmed.range(of: #"^(?:[-+*]|\d+[.)])\s+"#, options: .regularExpression) != nil {
                let start = index
                index += 1
                while index < lines.count {
                    let continuation = lines[index]
                    let continuationTrimmed = continuation.trimmingCharacters(in: .whitespaces)
                    if continuationTrimmed.isEmpty || startsNewBlock(lines: lines, index: index) { break }
                    guard continuation.first?.isWhitespace == true else { break }
                    index += 1
                }
                let source = lines[start..<index].joined(separator: "\n")
                append(kind: .listItem, source: source, analysisText: plainText(from: source))
                continue
            }

            if trimmed.hasPrefix(">") {
                let start = index
                index += 1
                while index < lines.count,
                      lines[index].trimmingCharacters(in: .whitespaces).hasPrefix(">") {
                    index += 1
                }
                let source = lines[start..<index].joined(separator: "\n")
                append(kind: .quote, source: source, analysisText: plainText(from: source))
                continue
            }

            let start = index
            index += 1
            while index < lines.count {
                if lines[index].trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ||
                    startsNewBlock(lines: lines, index: index) {
                    break
                }
                index += 1
            }
            let source = lines[start..<index].joined(separator: "\n")
            append(kind: .paragraph, source: source, analysisText: plainText(from: source))
        }

        return segments
    }

    static func assignParagraphs(
        in parsedSegments: [PaperMarkdownSegment]
    ) -> (
        segments: [PaperMarkdownSegment],
        paragraphs: [String],
        referenceParagraphs: [String],
        referenceHeading: String?
    ) {
        var segments = parsedSegments
        let candidateIndices = segments.indices.filter { index in
            segments[index].kind.isTranslatable && segments[index].analysisText?.isEmpty == false
        }
        let candidateTexts = candidateIndices.compactMap { segments[$0].analysisText }
        let trimmed = TextProcessing.excludeReferenceSection(from: candidateTexts)
        let referenceRange = contiguousRange(of: trimmed.referenceParagraphs, in: candidateTexts)
        var paragraphID = 1

        // Mark the complete Markdown span as references so figures, formulas, and
        // tables inside the bibliography are omitted from the translated reader too.
        if let referenceRange, let firstOffset = referenceRange.first {
            let firstSegmentIndex = candidateIndices[firstOffset]
            let endSegmentIndex = referenceRange.upperBound < candidateIndices.count
                ? candidateIndices[referenceRange.upperBound]
                : segments.endIndex
            for segmentIndex in firstSegmentIndex..<endSegmentIndex {
                segments[segmentIndex].isReference = true
            }
        }

        for (candidateOffset, segmentIndex) in candidateIndices.enumerated() {
            if let referenceRange, referenceRange.contains(candidateOffset) {
                continue
            }

            segments[segmentIndex].paragraphID = paragraphID
            paragraphID += 1
        }

        let bodyParagraphs = segments.compactMap { segment -> String? in
            guard segment.paragraphID != nil else { return nil }
            return segment.analysisText
        }
        let referenceParagraphs = segments.compactMap { segment -> String? in
            guard segment.isReference else { return nil }
            return segment.analysisText
        }

        return (segments, bodyParagraphs, referenceParagraphs, trimmed.heading)
    }

    static func readerFlowItems(
        segments: [PaperMarkdownSegment],
        results: [ParagraphResult]
    ) -> [ReaderFlowItem] {
        let resultByID = Dictionary(uniqueKeysWithValues: results.map { ($0.id, $0) })

        return segments.compactMap { segment in
            guard !segment.isReference else { return nil }

            if let paragraphID = segment.paragraphID,
               let result = resultByID[paragraphID] {
                return .paragraph(result)
            }

            switch segment.kind {
            case .image, .formula, .table, .code, .rawHTML:
                return .resource(
                    ReaderResourceBlock(
                        id: segment.id,
                        kind: segment.kind,
                        markdown: segment.source
                    )
                )
            case .heading, .paragraph, .listItem, .quote, .separator:
                return nil
            }
        }
    }

    static func plainText(from markdown: String) -> String {
        var text = markdown
        text = replacingMatches(in: text, pattern: #"(?s)!\[[^\]]*\]\([^)]+\)"#, template: " ")
        text = replacingMatches(in: text, pattern: #"(?m)^\s*#{1,6}\s+"#, template: "")
        text = replacingMatches(in: text, pattern: #"(?m)^\s*(?:[-+*]|\d+[.)])\s+"#, template: "")
        text = replacingMatches(in: text, pattern: #"(?m)^\s*>\s?"#, template: "")
        text = replacingMatches(in: text, pattern: #"\[([^\]]+)\]\([^)]+\)"#, template: "$1")
        text = replacingMatches(in: text, pattern: #"</?[^>]+>"#, template: " ")
        text = text
            .replacingOccurrences(of: "`", with: "")
            .replacingOccurrences(of: "**", with: "")
            .replacingOccurrences(of: "__", with: "")
            .replacingOccurrences(of: "~~", with: "")
            .replacingOccurrences(of: "&nbsp;", with: " ")
            .replacingOccurrences(of: "&amp;", with: "&")
            .replacingOccurrences(of: "&lt;", with: "<")
            .replacingOccurrences(of: "&gt;", with: ">")
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return text
    }

    // Match left to right, once. Repeated replacement passes can hide an already
    // protected URL inside a code or HTML token, leaving a literal placeholder.
    private static let tokenPattern = #"__PAPERBRIDGE_(?:TOKEN|BREAK)_\d+__"#
    private static let tokenRegex = try! NSRegularExpression(pattern: tokenPattern)
    private static let inlineRegex = try! NSRegularExpression(pattern: [
        tokenPattern,
        #"!\[[^\]]*\]\((?:[^()]|\([^()]*\))+\)"#,
        #"(?s:\$\$.*?\$\$|\\\[.*?\\\]|\\\(.*?\\\))"#,
        #"(?<!\\)\$(?!\$)(?:\\.|[^$\\\n])+\$"#,
        #"\x60[^\x60\n]+\x60"#,
        #"(?<=\])\((?:[^()\n]|\([^()\n]*\))+\)"#,
        #"https?://[^\s)>]+"#,
        #"</?[A-Za-z][^>]*>"#
    ].joined(separator: "|"))

    static func protectForTranslation(_ markdown: String, tokenOffset: Int = 0) -> ProtectedMarkdownPayload {
        var protectedText = ""
        var replacements: [String: String] = [:]
        var cursor = markdown.startIndex
        let range = NSRange(markdown.startIndex..., in: markdown)
        for match in inlineRegex.matches(in: markdown, range: range) {
            guard let span = Range(match.range, in: markdown) else { continue }
            let token = String(format: "__PAPERBRIDGE_TOKEN_%04d__", tokenOffset + replacements.count + 1)
            replacements[token] = String(markdown[span])
            protectedText += markdown[cursor..<span.lowerBound] + token
            cursor = span.upperBound
        }
        protectedText += markdown[cursor...]
        return ProtectedMarkdownPayload(text: protectedText, replacements: replacements)
    }

    private static func tokens(in text: String) -> [String] {
        tokenRegex.matches(in: text, range: NSRange(text.startIndex..., in: text)).compactMap {
            Range($0.range, in: text).map { String(text[$0]) }
        }
    }

    static func restoreProtectedTokens(
        in translatedText: String,
        from payload: ProtectedMarkdownPayload
    ) throws -> String {
        let expected = tokens(in: payload.text)
        guard tokens(in: translatedText) == expected else {
            throw AcademicMarkdownError.protectedTokenChanged(expected.first ?? "unexpected token")
        }
        var restored = ""
        var cursor = translatedText.startIndex
        for token in expected {
            guard let span = translatedText.range(of: token, range: cursor..<translatedText.endIndex),
                  let original = payload.replacements[token] else {
                throw AcademicMarkdownError.protectedTokenChanged(token)
            }
            restored += translatedText[cursor..<span.lowerBound] + original
            cursor = span.upperBound
        }
        restored += translatedText[cursor...]
        return restored.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    struct ConnectedBatch {
        struct Part {
            let paragraphID: Int
            let payload: ProtectedMarkdownPayload
        }
        var parts: [Part] = []

        private func boundary(_ index: Int) -> String { "__PAPERBRIDGE_BREAK_\(index)__" }

        var text: String {
            parts.enumerated().map { index, part in
                (index == 0 ? "" : "\n\n\(boundary(index))\n\n") + part.payload.text
            }.joined()
        }

        func restore(_ translation: String) throws -> [String] {
            let blocks: [String]
            if parts.count > 1 && !translation.contains("__PAPERBRIDGE_BREAK_") {
                // TranslateGemma can omit all break labels while keeping Markdown
                // paragraphs. Accept only exact alignment and validate each token below.
                blocks = translation.trimmingCharacters(in: .whitespacesAndNewlines)
                    .replacingOccurrences(of: #"\r?\n(?:[ \t]*\r?\n)+"#, with: "\n\n", options: .regularExpression)
                    .components(separatedBy: "\n\n")
                guard blocks.count == parts.count else {
                    throw AcademicMarkdownError.protectedTokenChanged("paragraph boundaries")
                }
            } else {
                var remaining = translation[...]
                blocks = try parts.indices.map { index in
                    guard index + 1 < parts.count else { return String(remaining) }
                    let marker = boundary(index + 1)
                    guard let split = remaining.range(of: marker) else {
                        throw AcademicMarkdownError.protectedTokenChanged(marker)
                    }
                    let content = remaining[..<split.lowerBound]
                    remaining = remaining[split.upperBound...]
                    return String(content)
                }
            }
            return try zip(parts, blocks).map { part, content in
                let result = try restoreProtectedTokens(in: content, from: part.payload)
                guard !result.isEmpty else {
                    throw AcademicMarkdownError.protectedTokenChanged("empty block")
                }
                return result
            }
        }
    }

    static func protectedChunks(_ text: String, maxChars: Int) -> [String] {
        let chunks = TextProcessing.chunkParagraph(text, maxChars: maxChars)
        guard chunks.count > 1, text.contains("__PAPERBRIDGE_"),
              chunks.flatMap({ tokens(in: $0) }) != tokens(in: text) else { return chunks }
        // A long, unspaced word can force a split through a token. Keep that
        // sentence together instead of sending two unusable token fragments.
        return TextProcessing.splitIntoSentences(text)
    }

    static func connectedBatches(
        segments: [PaperMarkdownSegment],
        maxChars: Int = TextProcessing.connectedTranslationBatchChars
    ) -> [ConnectedBatch] {
        var batches: [ConnectedBatch] = []
        var batch = ConnectedBatch()
        var length = 0
        var tokenOffset = 0
        for segment in segments where !segment.isReference && segment.kind.isTranslatable {
            guard let id = segment.paragraphID else { continue }
            let protected = protectForTranslation(segment.source, tokenOffset: tokenOffset)
            tokenOffset += protected.replacements.count
            for text in protectedChunks(protected.text, maxChars: maxChars) {
                let count = text.count
                if !batch.parts.isEmpty && length + 36 + count > maxChars {
                    batches.append(batch)
                    batch = ConnectedBatch()
                    length = 0
                }
                let payload = ProtectedMarkdownPayload(text: text, replacements: protected.replacements)
                length += count + (batch.parts.isEmpty ? 0 : 36)
                batch.parts.append(.init(paragraphID: id, payload: payload))
            }
        }
        if !batch.parts.isEmpty { batches.append(batch) }
        return batches
    }

    static func connectedMarkdown(
        segments: [PaperMarkdownSegment],
        translatedParts: [Int: [String]],
        failedParagraphs: Set<Int>
    ) -> String {
        render(segments: segments) { segment in
            guard !segment.isReference, let id = segment.paragraphID else { return segment.source }
            if failedParagraphs.contains(id) {
                return "> Translation unavailable. Original text follows.\n\n" + segment.source
            }
            guard let parts = translatedParts[id], !parts.isEmpty else { return segment.source }
            let text = parts.joined(separator: " ")
            switch segment.kind {
            case .heading, .listItem, .quote:
                let body = replacingMatches(
                    in: text, pattern: #"(?m)^[ \t]*(?:#{1,6}|[-+*]|\d+[.)]|>)\s+"#, template: ""
                )
                return applyStructure(of: segment, to: body)
            default:
                return text
            }
        }
    }

    static func translatedMarkdown(
        segments: [PaperMarkdownSegment],
        results: [ParagraphResult]
    ) -> String {
        let resultByID = Dictionary(uniqueKeysWithValues: results.map { ($0.id, $0) })
        return render(segments: segments) { segment in
            guard let paragraphID = segment.paragraphID,
                  let result = resultByID[paragraphID],
                  result.status == .ok else {
                return segment.source
            }
            return result.translationMarkdown ?? applyStructure(of: segment, to: result.translation)
        }
    }

    static func bilingualMarkdown(
        segments: [PaperMarkdownSegment],
        results: [ParagraphResult],
        targetLanguage: ReaderLanguage
    ) -> String {
        let resultByID = Dictionary(uniqueKeysWithValues: results.map { ($0.id, $0) })
        return render(segments: segments) { segment in
            guard let paragraphID = segment.paragraphID,
                  let result = resultByID[paragraphID],
                  result.status == .ok else {
                return segment.source
            }

            let translation = result.translationMarkdown ?? applyStructure(of: segment, to: result.translation)
            if segment.kind == .heading {
                return segment.source + "\n\n" + translation
            }

            let quotedTranslation = translation
                .components(separatedBy: "\n")
                .map { $0.isEmpty ? ">" : "> \($0)" }
                .joined(separator: "\n")
            return """
            \(segment.source)

            > **\(targetLanguage.displayName) translation**
            >
            \(quotedTranslation)
            """
        }
    }

    static func localAssetPaths(in markdown: String) -> Set<String> {
        let patterns = [
            #"!\[[^\]]*\]\((?:<)?([^)>\s]+)(?:>)?(?:\s+[^)]*)?\)"#,
            #"(?<!!)\[[^\]]+\]\((?:<)?([^)>\s]+)(?:>)?(?:\s+[^)]*)?\)"#,
            #"(?i)<img\b[^>]*\bsrc\s*=\s*[\"']([^\"']+)[\"']"#
        ]
        var paths: Set<String> = []

        for pattern in patterns {
            guard let regex = try? NSRegularExpression(pattern: pattern) else { continue }
            let range = NSRange(markdown.startIndex..<markdown.endIndex, in: markdown)
            for match in regex.matches(in: markdown, range: range) {
                guard match.numberOfRanges > 1,
                      let swiftRange = Range(match.range(at: 1), in: markdown) else { continue }
                let rawPath = String(markdown[swiftRange])
                    .removingPercentEncoding ?? String(markdown[swiftRange])
                let lowercased = rawPath.lowercased()
                guard !rawPath.hasPrefix("/"),
                      !rawPath.hasPrefix("#"),
                      !lowercased.hasPrefix("http://"),
                      !lowercased.hasPrefix("https://"),
                      !lowercased.hasPrefix("data:"),
                      lowercased.range(
                        of: #"^[a-z][a-z0-9+.-]*:"#,
                        options: .regularExpression
                      ) == nil else { continue }
                paths.insert(rawPath)
            }
        }

        return paths
    }

    private static func render(
        segments: [PaperMarkdownSegment],
        transform: (PaperMarkdownSegment) -> String
    ) -> String {
        var output = ""
        for segment in segments {
            if segment.kind == .separator {
                if !output.hasSuffix("\n") { output.append("\n") }
                output.append(segment.source)
                continue
            }

            if !output.isEmpty, !output.hasSuffix("\n") {
                output.append("\n")
            }
            output.append(transform(segment))
        }
        return output
            .replacingOccurrences(of: #"\n{4,}"#, with: "\n\n\n", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
            + "\n"
    }

    private static func applyStructure(of segment: PaperMarkdownSegment, to translation: String) -> String {
        let trimmedTranslation = translation.trimmingCharacters(in: .whitespacesAndNewlines)
        switch segment.kind {
        case .heading:
            let prefix = segment.source.prefix { $0 == "#" }
            return "\(prefix) \(trimmedTranslation)"
        case .listItem:
            if let match = segment.source.range(
                of: #"^\s*(?:[-+*]|\d+[.)])\s+"#,
                options: .regularExpression
            ) {
                return String(segment.source[match]) + trimmedTranslation
            }
            return trimmedTranslation
        case .quote:
            return trimmedTranslation
                .components(separatedBy: "\n")
                .map { "> \($0)" }
                .joined(separator: "\n")
        default:
            return trimmedTranslation
        }
    }

    private static func contiguousRange<T: Equatable>(of needle: [T], in haystack: [T]) -> Range<Int>? {
        guard !needle.isEmpty, needle.count <= haystack.count else { return nil }
        for start in 0...(haystack.count - needle.count) {
            let end = start + needle.count
            if Array(haystack[start..<end]) == needle {
                return start..<end
            }
        }
        return nil
    }

    private static func startsNewBlock(lines: [String], index: Int) -> Bool {
        guard lines.indices.contains(index) else { return false }
        let trimmed = lines[index].trimmingCharacters(in: .whitespaces)
        return isFenceStart(trimmed) ||
            isDisplayFormulaStart(trimmed) ||
            htmlBlockTerminator(for: trimmed) != nil ||
            isImageOnlyLine(trimmed) ||
            isMarkdownTableStart(lines: lines, index: index) ||
            trimmed.range(of: #"^#{1,6}\s+"#, options: .regularExpression) != nil ||
            trimmed.range(of: #"^(?:[-+*]|\d+[.)])\s+"#, options: .regularExpression) != nil ||
            trimmed.hasPrefix(">")
    }

    private static func isFenceStart(_ line: String) -> Bool {
        line.hasPrefix("```") || line.hasPrefix("~~~")
    }

    private static func isDisplayFormulaStart(_ line: String) -> Bool {
        line.hasPrefix("$$") || line.hasPrefix("\\[")
    }

    private static func containsFormulaTerminator(_ line: String, terminator: String) -> Bool {
        if terminator == "$$" {
            return line.components(separatedBy: "$$").count > 2
        }
        return line.dropFirst(2).contains(terminator)
    }

    private static func htmlBlockTerminator(for line: String) -> String? {
        let lowercased = line.lowercased()
        if lowercased.hasPrefix("<table") { return "</table>" }
        if lowercased.hasPrefix("<details") { return "</details>" }
        if lowercased.hasPrefix("<figure") { return "</figure>" }
        return nil
    }

    private static func isImageOnlyLine(_ line: String) -> Bool {
        line.range(
            of: #"^(?:!\[[^\]]*\]\([^)]+\)\s*)+$"#,
            options: .regularExpression
        ) != nil || line.lowercased().hasPrefix("<img ")
    }

    private static func isMarkdownTableStart(lines: [String], index: Int) -> Bool {
        guard lines.indices.contains(index), lines.indices.contains(index + 1), lines[index].contains("|") else {
            return false
        }
        let delimiter = lines[index + 1].trimmingCharacters(in: .whitespaces)
        return delimiter.range(
            of: #"^\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?$"#,
            options: .regularExpression
        ) != nil
    }

    private static func replacingMatches(in text: String, pattern: String, template: String) -> String {
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return text }
        let range = NSRange(text.startIndex..<text.endIndex, in: text)
        return regex.stringByReplacingMatches(in: text, range: range, withTemplate: template)
    }
}
