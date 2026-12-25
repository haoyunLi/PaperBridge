import Foundation

// Edits provide their exact range; identical paragraphs elsewhere must never be
// used to guess the identity of a bookmark, translation, or highlighted quote.
struct ParagraphMutationMapping {
    let oldRange: Range<Int>
    let replacementCount: Int

    var newRange: Range<Int> { oldRange.lowerBound..<(oldRange.lowerBound + replacementCount) }

    func destinations(for index: Int) -> [Int] {
        if index < oldRange.lowerBound { return [index] }
        if index >= oldRange.upperBound { return [index + replacementCount - oldRange.count] }
        return Array(newRange)
    }

    func sourceIndex(for index: Int) -> Int? {
        if index < newRange.lowerBound { return index }
        if index >= newRange.upperBound { return index - replacementCount + oldRange.count }
        return oldRange.count == 1 && replacementCount == 1 ? oldRange.lowerBound : nil
    }

    func remap(_ annotation: PaperAnnotation, old: [ParagraphResult], new: [ParagraphResult]) -> PaperAnnotation {
        if annotation.resolvedScope == .paper { return annotation }
        guard annotation.resolvedScope == .reader else {
            var preserved = annotation
            preserved.needsReview = true
            return preserved
        }
        let index = annotation.paragraphID - 1
        let candidates = destinations(for: index).filter { new.indices.contains($0) }
        var targetIndex = candidates.first ?? index
        var range: NSRange?
        if old.indices.contains(index), annotation.needsReview != true {
            let source = annotation.side == .original ? old[index].original : old[index].translation
            if !oldRange.contains(index), let candidate = candidates.first {
                let target = annotation.side == .original ? new[candidate].original : new[candidate].translation
                if source == target { range = annotation.resolvedRange(in: target) }
            } else if annotation.side == .original, let originalRange = annotation.resolvedRange(in: source) {
                var matches: [(Int, NSRange)] = []
                for candidate in candidates {
                    let target = new[candidate].original
                    // Merging: relocate the complete old paragraph before relocating its quote.
                    if let parent = uniqueRange(of: source, in: target) {
                        matches.append((candidate, NSRange(location: parent.location + originalRange.location,
                                                           length: originalRange.length)))
                    // Splitting: preserve the occurrence within the retained source slice.
                    } else if let slice = uniqueRange(of: target, in: source),
                              originalRange.location >= slice.location,
                              NSMaxRange(originalRange) <= NSMaxRange(slice) {
                        matches.append((candidate, NSRange(location: originalRange.location - slice.location,
                                                           length: originalRange.length)))
                    }
                }
                if matches.isEmpty {
                    matches = candidates.compactMap { candidate in
                        uniqueRange(of: annotation.quote, in: new[candidate].original).map { (candidate, $0) }
                    }
                }
                if matches.count == 1 { (targetIndex, range) = (matches[0].0, matches[0].1) }
            }
        }
        let target = new.indices.contains(targetIndex)
            ? (annotation.side == .original ? new[targetIndex].original : new[targetIndex].translation) : ""
        var result = PaperAnnotation(id: annotation.id, paragraphID: targetIndex + 1, side: annotation.side,
            quote: annotation.quote, rangeLocation: range?.location ?? annotation.rangeLocation,
            rangeLength: range?.length ?? annotation.rangeLength, scope: annotation.resolvedScope,
            context: range == nil ? annotation.context : target, locator: range == nil ? annotation.locator : nil,
            pdfAnchors: annotation.pdfAnchors, highlightColor: annotation.highlightColor,
            note: annotation.note, createdAt: annotation.createdAt)
        result.needsReview = range == nil
        return result
    }

    private func uniqueRange(of needle: String, in text: String) -> NSRange? {
        guard !needle.isEmpty else { return nil }
        let text = text as NSString
        let first = text.range(of: needle)
        guard first.location != NSNotFound else { return nil }
        let start = first.location + 1
        let next = text.range(of: needle, range: NSRange(location: start, length: text.length - start))
        return next.location == NSNotFound ? first : nil
    }
}

struct PaperSection: Identifiable, Equatable {
    let id: Int
    let title: String
    let paragraphIDs: [Int]
}

struct ParagraphQualityIssue: Identifiable, Equatable {
    let paragraphID: Int
    let reason: String
    var id: Int { paragraphID }
}

enum PaperReadingAnalysis {
    // One source pass feeds the outline, reading guide, section queue and quality hints.
    static func headings(in paper: PaperDocument) -> [Int: String] {
        var headings: [Int: String] = [:]
        for segment in paper.markdownSegments ?? [] where segment.kind == .heading && !segment.isReference {
            if let id = segment.paragraphID, id > 0, id <= paper.paragraphs.count {
                headings[id] = segment.analysisText ?? paper.paragraphs[id - 1]
            }
        }
        for (index, text) in paper.paragraphs.enumerated() where headings[index + 1] == nil {
            headings[index + 1] = TextProcessing.detectedSectionTitle(in: text)
        }
        return headings
    }

    static func sections(in paper: PaperDocument, detected: [Int: String]? = nil) -> [PaperSection] {
        guard !paper.paragraphs.isEmpty else { return [] }
        var headings = detected ?? headings(in: paper)
        if headings[1] == nil { headings[1] = headings.isEmpty ? "Document" : "Opening material" }
        let starts = headings.keys.sorted()
        return starts.enumerated().map { index, start in
            let end = index + 1 < starts.count ? starts[index + 1] : paper.paragraphs.count + 1
            return PaperSection(id: start, title: headings[start]!, paragraphIDs: Array(start..<end))
        }
    }

    static func overviewParagraphIDs(in sections: [PaperSection]) -> [Int] {
        sections.filter {
            $0.title.range(of: #"(?i)\b(abstract|conclusions?|concluding remarks)\b|摘要|结论"#,
                           options: .regularExpression) != nil
        }.flatMap(\.paragraphIDs)
    }

    static func qualityIssues(in paper: PaperDocument, detected: [Int: String]? = nil) -> [ParagraphQualityIssue] {
        let titles = detected ?? headings(in: paper)
        let protectedIDs = Set((paper.markdownSegments ?? []).filter {
            $0.kind != .paragraph || $0.isReference
        }.compactMap(\.paragraphID))
        return paper.paragraphs.enumerated().compactMap { index, paragraph in
            let id = index + 1
            let text = paragraph.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !protectedIDs.contains(id), !text.isEmpty,
                  titles[id] == nil else { return nil }
            // Complete sentences cannot match the truncation rules. A numeric
            // fragment such as "3.14." still needs the detached-number check.
            if let end = text.last, ".!?。！？:：;；".contains(end),
               end != "." || text.rangeOfCharacter(from: .letters) != nil { return nil }
            let reason: String?
            if text.range(of: #"[A-Za-z]{2,}[-‐]\s*$"#, options: .regularExpression) != nil {
                reason = "Possible cut-off word at the end. Compare with the next block and original page."
            } else if text.range(of: #"(?i)\b(in case of|where we|such as|given by|defined as)\s*$"#, options: .regularExpression) != nil {
                reason = "This phrase appears unfinished. The continuation may be in the next block."
            } else if text.range(of: #"^[\d\s.,()\[\]+=×÷−*/^_]+$"#, options: .regularExpression) != nil {
                reason = "Possible detached number, equation fragment, or plot label. Check the original before merging."
            } else if text.count > 100 && text.range(of: #"[.!?。！？:：;；][\"'”’）)\]]*\s*$"#, options: .regularExpression) == nil {
                reason = "No sentence-ending punctuation was found. This can be valid near a formula; check the source."
            } else {
                reason = nil
            }
            return reason.map { ParagraphQualityIssue(paragraphID: id, reason: $0) }
        }
    }
}

/// Index only explicit source labels. Never infer numbering from the position of
/// an image in the file, or from a model-generated translation.
struct ReaderResourceIndex {
    struct Link: Identifiable, Hashable {
        let id: Int
        let label: String
        let kind: MarkdownSegmentKind
    }

    private var destinations: [String: Link] = [:]
    private(set) var labels: [Int: String] = [:]
    private static let figure = #"(?:(?<![\p{L}\d])(?:figure|fig\.?)\h*|图\h*)(S?\d{1,4})"#
    private static let table = #"(?:(?<![\p{L}\d])(?:table|tab\.?)\h*|表\h*)(S?\d{1,4})"#
    private static let equation = #"(?:(?<![\p{L}\d])(?:equation|eq\.?)\h*|公式\h*)[（(]?\h*(S?\d{1,4})"#
    private static let end = #"(?![a-z0-9_]|[.-]\d)"#
    private static let mentions = try! NSRegularExpression(
        pattern: "(?i)(?:" + figure + "[a-z]?|" + table + "|" + equation + ")" + end
    )
    private static let figureCaption = caption(figure)
    private static let tableCaption = caption(table)
    private static let tag = try! NSRegularExpression(pattern: #"\\tag\*?\s*\{\s*([Ss]?\d{1,4})\s*\}"#)
    private static func caption(_ prefix: String) -> NSRegularExpression {
        try! NSRegularExpression(pattern: #"(?i)^\s*(?:\*\*)?"# + prefix + end + #"(?:\*\*)?\h*(?:[.:：。|｜—]|$)"#)
    }

    init(segments: [PaperMarkdownSegment]) {
        let blocks = segments.filter { $0.kind != .separator }
        var candidates: [String: Set<Int>] = [:]
        var byID: [Int: Set<String>] = [:]
        var kinds: [Int: MarkdownSegmentKind] = [:]
        func add(_ label: String, to segment: PaperMarkdownSegment) {
            candidates[label, default: []].insert(segment.id)
            byID[segment.id, default: []].insert(label)
            kinds[segment.id] = segment.kind
        }
        for (i, block) in blocks.enumerated() where !block.isReference {
            switch block.kind {
            case .image, .table:
                let isImage = block.kind == .image
                let caption = isImage ? Self.figureCaption : Self.tableCaption
                let title = isImage ? "Figure " : "Table "
                // MinerU writes the caption below a figure and above a table.
                let neighbor = i + (isImage ? 1 : -1)
                if blocks.indices.contains(neighbor), !blocks[neighbor].isReference,
                   let text = blocks[neighbor].analysisText,
                   let number = Self.capture(caption, in: text) {
                    add(title + number, to: block)
                }
                let source = block.source.trimmingCharacters(in: .whitespacesAndNewlines)
                if isImage, source.hasPrefix("!["), let stop = source.firstIndex(of: "]"),
                   let number = Self.capture(caption, in: String(source[..<stop].dropFirst(2))) {
                    add(title + number, to: block)
                } else if !isImage, let start = source.range(of: "<caption>", options: .caseInsensitive),
                          let stop = source.range(of: "</caption>", options: .caseInsensitive), start.upperBound <= stop.lowerBound,
                          let number = Self.capture(caption, in: String(source[start.upperBound..<stop.lowerBound])) {
                    add(title + number, to: block)
                }
            case .formula:
                for match in Self.tag.matches(in: block.source, range: NSRange(block.source.startIndex..., in: block.source)) {
                    add("Equation " + (block.source as NSString).substring(with: match.range(at: 1)).uppercased(), to: block)
                }
            default: continue
            }
        }
        for (label, ids) in candidates where ids.count == 1 {
            guard let id = ids.first, byID[id]?.count == 1, let kind = kinds[id] else { continue }
            destinations[label] = Link(id: id, label: label, kind: kind)
            labels[id] = label
        }
    }

    func links(in text: String) -> [Link] {
        guard !destinations.isEmpty else { return [] }
        let names = ["Figure ", "Table ", "Equation "]
        let source = text as NSString
        var result: [Link] = []
        var seen = Set<Int>()
        for match in Self.mentions.matches(in: text, range: NSRange(location: 0, length: source.length)) {
            for i in names.indices where match.range(at: i + 1).location != NSNotFound {
                let label = names[i] + source.substring(with: match.range(at: i + 1)).uppercased()
                if let link = destinations[label], seen.insert(link.id).inserted { result.append(link) }
            }
        }
        return result
    }

    private static func capture(_ regex: NSRegularExpression, in text: String) -> String? {
        guard let match = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) else { return nil }
        return (text as NSString).substring(with: match.range(at: 1)).uppercased()
    }
}
