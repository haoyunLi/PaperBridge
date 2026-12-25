# PaperBridge for Windows (development preview)

## Download for Windows x64

| Edition | How to open it | Download |
| --- | --- | --- |
| Portable | Double-click the EXE to open PaperBridge without installing it. | [Download Portable](https://github.com/haoyunLi/PaperBridge/releases/download/windows-v0.2.168/PaperBridge-Windows-0.2.168-x64-Portable.exe) |
| Setup | Run the installer, then open PaperBridge from the Start menu. | [Download Setup](https://github.com/haoyunLi/PaperBridge/releases/download/windows-v0.2.168/PaperBridge-Windows-0.2.168-x64-Setup.exe) |

You can open and annotate a PDF immediately. Choose **Local AI setup** to detect your hardware and install the components for translation or scanned PDFs. The app checks for updates automatically by default.

Both downloads are unsigned. If SmartScreen shows **Windows protected your PC**, check that the file came from the official release. On a PC that allows it, choose **More info → Run anyway**. For a missing window after that step, see the startup guide. [Windows 0.2.168 release and SHA-256 checksums](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.168) · [Windows startup guide](SIGNING.md#允许运行后没有看到窗口)

Updates appear at startup and can be checked manually under **Settings → Updates**. **Later** dismisses the current prompt. **Skip this version** also suppresses automatic prompts and background downloads for that release after restart. **Check now** can still find it. Future releases appear normally. During an in-app update, **Cancel download** stops the transfer. Select **Download** to retry in the same session.

In the installed edition, once Setup has downloaded and passed verification, choose **Open installer** or select **Open Windows … Setup when I close PaperBridge**. The checkbox applies to the displayed version for this session. When you close the reader, PaperBridge saves your work, checks the file again and asks Windows to open the standard setup wizard.

## Windows and macOS features

This folder contains a Windows desktop port of PaperBridge. It follows the macOS app's local-first workflow and visual language. The Windows code is under active development; see the [111-item macOS 1.9↔Windows feature mapping](FEATURE_MAPPING.md), [macOS 1.9.1 incremental gap report](MAC_1_9_1_GAPS.md), [macOS 1.10 incremental mapping](MAC_1_10_GAPS.md), [parity summary](PARITY.md), and [whole-app review](WHOLE_APP_REVIEW.md) for current differences before treating it as a 1:1 replacement.

The parity target is **the same functionality and available actions**. Windows layout adapts to its fonts, window size and display scaling; macOS pixel dimensions are a reference, not a requirement.

### Reading tools in the Windows development branch

| To do this | Use |
| --- | --- |
| Read a sample without downloading a model | **Try a Practice Paper** in Getting Started |
| Open text from another app | **Ctrl+Shift+V**, paste, then **Ctrl+Enter**. **Esc** keeps the draft until you quit. |
| Search both languages | **Ctrl+F**, then **Ctrl+G** or **Ctrl+Shift+G** to cycle through matching paragraphs |
| Read around a match or follow a numbered figure, table or equation | **Show in Context** or a reference below the paragraph. **Ctrl+[** returns to the same match. **Ctrl+]** goes forward. |
| Add a note or toggle the inspector | Select text and press **Ctrl+Shift+N**. **Ctrl+Shift+I** toggles the inspector. |
| Reopen a paper | **Ctrl+Shift+L**, filter by progress, title or tags, then press **Enter** on a single result |

**Full Translation** can translate groups of paragraphs together while keeping your Reader translations intact. In structured documents, **Build from Reader** reuses paragraph translations. **Translate in Context** starts a separate pass on an older draft. You can still read the existing draft if the new one fails.

See the [Mac 1.11 feature comparison](MAC_1_11_GAPS.md) for individual checks and remaining platform differences.

In the 0.2.98 development build, an inactive Ollama model download times out and can be resumed. Progress updates identify the model even when the server only reports byte counts. During translation, a server memory error opens the smaller-model recovery path and retains completed work.

Version 0.2.97 reads the current and older NVIDIA driver reports when selecting a CUDA runtime. The setup guide considers free space and installed models along with RAM and dedicated GPU memory. Press Enter in the guide to continue, or Tab to another action.

In 0.2.96 the portable launcher shows **Opening PaperBridge…** while it extracts the reader. This appears after Windows accepts the launch. Model downloads that end without a completion message are checked against the local model list before PaperBridge offers to use them. For a standard local Ollama installation, the guide and model settings show the free space on the model drive. If it fills up, you can free space and resume the download or use an installed model.

Version 0.2.95 adds links from a Reader paragraph to its first and last original PDF pages. Reopening an older OCR paper can recover this range from its saved parser data and preserve its translations, bookmarks and figures. Local model requests use the macOS ten-minute idle limit. Settings can release a loaded model from memory while keeping its installed files. The in-app updater checks the signed GitHub build proof and saves reading progress before it opens the Windows setup wizard.

Version 0.2.93 improves reading order across tables and paper columns, keeps model names such as BERT with their subscripts, and refreshes actual GPU memory use while Local AI settings are open. If a translation model runs out of memory or loses its connection, the reader keeps completed work and offers a model change.

Version 0.2.88 follows the Mac paragraph translation prompt in all eleven reader languages. PDF text extraction keeps raised footnotes separate when the main paragraph continues on the next page. Inline Computer Modern summation signs can retain their upper and lower limits. This release also adds GitHub build provenance for both Windows downloads.

Version 0.2.87 adds the native Edit menu, F11 full screen, Ctrl+, for Settings and a version panel under Help. Equations in ordinary Markdown also support the TeX parenthesis and bracket delimiters. Reader can retry a local translation while keeping its original formulas and code. Saved notes on repeated words can recover their position when the full surrounding passage identifies the occurrence. Summaries and full translations now recognize an entire page of numbered references and resume at the appendix. Earlier drafts remain available to read or regenerate. Structured PDF imports can translate sentences following display equations and retain an incomplete equation as printed text.

Version 0.2.85 renders inline and display equations in academic HTML tables and figure captions with bundled offline fonts. Reader and exported resource bundles also preserve printed image paths and data-file examples inside indented, list and quotation code blocks.

Version 0.2.84 can find an existing standalone Ollama server or a custom desktop installation. Local AI setup can start the standalone server on the configured local port. It also finds MinerU in Python install manager runtimes, including custom locations. Paragraph edits recover older notes with a unique quotation and keep names with composed or decomposed accents readable after editing and reopening.

Version 0.2.83 preserves code listings in Paper and in the paragraph editor, including indentation after edits, splits and Undo. Reader and Overview notes keep the spaces at both ends of a selection. Overlapping highlights show the most recently applied color on their shared text. When a paragraph is shortened to a passage from the original, separate notes on repeated words stay with the occurrences you marked.

Version 0.2.81 checks saved Reader and Paper quotations before showing their navigation and export status. Auto-detect can also locate MinerU in standard per-user Python directories.

Version 0.2.80 keeps PDF code samples on their original lines and preserves indentation in fixed-pitch listings. Pasted-text and PDF translations protect web and email addresses. Local AI setup also looks for another working MinerU installation when an earlier one fails its runtime check.

Version 0.2.79 uses dedicated GPU memory when suggesting a local translation model, checks that a detected MinerU Python installation can actually run, and preserves clickable web and email addresses in translated structured papers.

Version 0.2.78 lets you select, translate and annotate long passages, including quotations spanning PDF pages. The inspector shows the first eight lines and saves the entire quotation. Reflow at Full Sentences keeps Japanese and Chinese opening quotation marks with the statement they introduce and retains French closing guillemets with the quoted sentence.

Version 0.2.77 can recover older PDF notes when their quotation occurs once on the saved page. An ambiguous quotation stays marked for review. Regenerating a summary from the Windows menu refreshes older saved text, and exported analysis carries the same warning shown in the reader after a paragraph edit. If a CUDA operation fails during preflight, the legacy MinerU parser uses its CPU pipeline for that import.

The 0.2.76 build restores the reader after a startup retry on Windows short paths. It also keeps code spans and nested figures intact during translation and opens saved supplementary PDFs in the default Windows viewer. You can read linked Markdown, text, CSV, TSV and images inside PaperBridge. Closing the supplement returns to your place in the paper. The portable Markdown bundle also keeps attachments linked inside HTML figures and filenames with parentheses.

Version 0.2.74 keeps figure captions, table captions and column groups in folded figures. Opening a saved note expands the figure that contains it. Installed copies can download and verify an update in Settings, then open the Windows installer on request. Portable copies can show the verified file in Explorer.

Version 0.2.73 remembers the visible table cell in Paper and Full Translation. Changing text size or reading width and reopening the document restores the row and the visible column, including wide tables with their own scrollbar.

Version 0.2.72 keeps separate reading positions for the original, translated and bilingual Paper views. Switching between them or reopening a paper brings back the passage last read in each view.

Version 0.2.71 remembers the visible passage and language in Paper view. Reopening a paper with a different text size or reading width restores the passage at its saved height in the window. Older saved papers can still reopen at their recorded scroll position.

Version 0.2.70 opens article web links in the default browser. Links to Markdown headings jump within the current paper, including repeated headings and non-English text. Closing the window immediately after a jump saves that reading position for the next launch.

Version 0.2.69 checks the MinerU backend selected for the current paper. On Windows x64 with ONNX, Settings and onboarding show whether Auto selected DirectML or CPU, and compatibility mode reports CPU. Setup preserves this choice when reusing or repairing the parser.

Version 0.2.68 keeps the editorial sidebar out of the Overview and Introduction when importing PLOS papers with this layout. It preserves author contribution markers and labels PDF translations with their saved language. The bilingual export also explains how to obtain text from an image-only scan.

Version 0.2.67 keeps article titles inside their numbered passages in the analysis report. Inline links and the headings in the original and translated papers are preserved.

Version 0.2.66 preserves each validated summary quotation with its original paragraph number and line breaks in analysis Markdown. Papers without a summary export only their available reading material and notes.

Version 0.2.65 restores the heading, list and quotation formatting of structured translations saved as plain text. The reader can reopen those translations offline.

Version 0.2.64 preserves links in structured translations when the model uses localized punctuation. To repair an existing translated link, open the paragraph’s actions and choose **Translate This Paragraph**.

Version 0.2.62 matches the Mac translation range when a figure or table is at the top of Reader. Current section uses the selected paragraph in that case, and follows the visible paragraph when text is at the top.

Version 0.2.61 shows every visible page when reading a landscape PDF at reduced zoom. Reading to the end, resizing the window and reopening the paper preserve the pages on screen.

Version 0.2.60 keeps the introduction available for translation and summaries when a table of contents lists References. Reopening an affected older paper offers to refresh its saved summary and full translation.

Version 0.2.59 lets you use a detected MinerU parser for PDF imports from Getting Started or Local AI setup. A new install enables OCR when PDF text-only mode was selected. Changing the parser in the background keeps an active translation running.

Version 0.2.58 keeps row breaks and column separators when you quote across table cells. Notes, highlights, quick lookups and Markdown exports use the visible quote. Opening a verified older table annotation restores its readable quote.

Version 0.2.57 preserves a parser path or acceleration mode you select while Local AI setup is repairing MinerU in the background. Both the first-run guide and the advanced setup panel apply the current preferences.

Version 0.2.56 keeps Markdown tables without outer pipes out of translation and summaries. Text following mixed-case HTML closing tags and fenced code remains readable and available for translation. Affected saved blocks offer **Re-extract PDF as New Copy** in the Reader.

Version 0.2.55 fixes MinerU 4 imports of papers with charts and tables on Windows. If an earlier import fell back to ordinary PDF text, use More to extract an independent copy with MinerU. Your annotations stay with their original copy.

Version 0.2.54 preserves scientific notation in MinerU paragraphs used for search, summaries, evidence links and paragraph explanations. Older papers recover identifiers from their saved Markdown. Affected summaries show a refresh prompt.

Version 0.2.53 preserves scientific identifiers in MinerU section titles. The outline, reader search and translation ranges distinguish `model_A` from `modelA`, including when reopening a paper saved by an older release.

Version 0.2.52 gives highlights and notes their own Undo command in the inspector and Selection menu. Use Undo Paragraph Edit to restore source text while keeping later annotations and bookmarks. Opening an outdated annotation in an older workspace preserves other notes and highlights that share its ID. If a saved Reader passage moves and its quote occurs only once, opening it recovers the highlight and lets you edit the original note.

Version 0.2.50 restores a saved full translation when you undo a paragraph edit. If you generated a new draft after editing, undo keeps that draft for review.

Version 0.2.49 shows where Ollama has loaded each model in Local AI setup and Settings → Models. It also recognizes installed models saved under their default tag, so opening a task or one-click setup keeps the installed model.

Version 0.2.48 keeps section headings and their Reader numbers when summarizing pasted text, PDF text or MinerU Markdown. It also supports deeply nested Windows temporary directories and model cache paths when running MinerU 4.1+.

Version 0.2.47 opens the saved bilingual summary and its source quotations from the Paper menu or More, including when the model is offline. After editing the paper, use the same command to refresh the summary. **Regenerate** in the summary panel requests a new result.

Version 0.2.46 recognizes an unfinished printed bullet list that continues on the following PDF page. When the text returns to the body margin, the next paragraph can be selected, translated and annotated separately. New imports use these boundaries. Saved papers retain their paragraph and annotation positions.

Version 0.2.45 reads a public Windows update feed with the version, size and SHA-256 of each edition. The release workflow updates the feed after both public downloads pass the Windows launch and offline reading checks. If the feed is unavailable, the app checks the GitHub Releases API.

Version 0.2.44 gives the library dialog its own search. Closing it restores the sidebar's existing filter. Confirming **Settings → Local Data → Remove all saved PaperBridge data** clears saved MinerU extractions and interrupted saves along with the papers. Imported PDFs and the separately installed tools stay available.

Version 0.2.43 opens the library from its index after checking which paper files changed. Opening a paper still validates its content. An interrupted or damaged save retains the last usable backup. Label edits now match macOS for equivalent Unicode spellings and tag order.

Version 0.2.42 adds a retry link that works when the Windows reader interface cannot load. If the reader process stops unexpectedly, a Windows dialog reports the reason and lets you reopen the last saved workspace or close PaperBridge.

Version 0.2.41 retains locally linked figures, supplementary protocols and data when a Markdown caption or link title wraps onto another line. It also follows used reference-style links and images, including links inside a supplement. The moved bundle keeps the original filenames and directories.

Version 0.2.40 recognizes numbered section headings pasted directly after a sentence and separates a bibliography heading from its first citation. For example, clicking **2 Methods** in the outline takes you to the start of the methods passage. New imports keep the printed section numbers, citation brackets and final punctuation. Existing papers keep their saved paragraph IDs and annotation offsets.

Version 0.2.39 keeps author names and affiliation numbers together in Reader translations, full translations and exports. It recognizes numbered author lists followed by their institutional affiliations. The surrounding title, institution names and body still go through the translation model. A custom translation style or a matching name in your glossary uses the normal model translation path.

Version 0.2.38 preserves the directories and filenames of linked MinerU attachments in Markdown bundles. You can move the exported folder and still follow a supplement to its figures, datasets and other Markdown files. A missing file is counted in the export status.

Version 0.2.37 fixes search in the Reader, paper library and saved terminology. Searches for `STRASSE` find `Straße`, and `flux` finds the printed ligature `ﬂux`. Accents and scientific subscripts stay significant. The Reader searches the source and translation separately. Saved terminology uses the same matching rules when preparing translation requests.

Version 0.2.36 fixes reopening the Portable executable while a reader is running. Each launch now extracts into a separate temporary folder. Opening the download again brings back the existing window, which can continue loading PDF pages and language resources.

Version 0.2.35 keeps complete characters, scientific sentences and protected formulas together when preparing new full-paper translations. Existing drafts resume on their saved boundaries. For PDFs with a narrow journal information column, new imports separate publication details from the article and keep raised affiliation numbers with the authors. Use a new extraction copy to keep annotations on an earlier import.

Version 0.2.34 adds **Continue in Background** during first-run setup. You can read while Ollama, MinerU, or a model downloads. To check a model or cancel its download, open **Settings → Local AI**. For an active tool installation, choose **Detect and install local AI** there. On the optional MinerU and explanation steps, **Continue** advances the guide without starting a download.

Version 0.2.33 separates printed footnotes and numbered subsection headings in newly imported PDFs. The Reader and full-paper translation preserve raised footnote labels. Columns separated by wide blank space follow the reading order of the page, and long summaries keep complete supporting sentences together. Re-extract an existing PDF as a new copy to use the updated text extraction and keep your original annotations.

Version 0.2.32 keeps split author lists together in two-column PDF bibliographies. Summary citations preserve the original spelling of accented text, and a link selects the quoted passage when it occurs once in the paragraph. Long summaries count complete Unicode characters when splitting text and validating quotes.

Version 0.2.31 recognizes title-first DOI citations in unlabelled bibliographies and keeps method sections after reference lists available for translation and summaries. Local full-paper translation checks short headings for added explanations or formulas before accepting a retry.

Version 0.2.30 flags saved selections that have disappeared from a regenerated summary or full translation. If a local translation drops a formula or other protected Markdown, **Resume unfinished batches** retries the affected passages in smaller pieces. PaperBridge keeps the original passage until it can restore all protected content.

Version 0.2.29 added optional background downloads in **Settings → Updates**. PaperBridge fetches the matching Windows edition through Chromium, checks its size and SHA-256 against the GitHub release, and offers **Show downloaded update**. Close PaperBridge and open the verified file when you want to switch versions. This release also fixes the reading position after an Overview link, scientific tokens split across PDF pages, and focus when switching reading-appearance sliders.

Version 0.2.28 repairs wrapped PDF text such as `3D` and `GPT-4` and preserves a minus sign at a line break. Reader paragraph merges retain duplicate notes at their original occurrence when spacing changes. Reflow counts visible characters and splits at sentence boundaries. You can undo these edits in the Reader.

Version 0.2.27 lets you download an available update directly from the banner or **Settings → Updates**. An installed copy offers the installer. A portable copy offers the portable download when that edition is available. Your browser handles the download, and you choose when to open the new version.

Version 0.2.26 preserves display-math delimiters and code verbatim in Markdown translations. If the model changes a protected marker, the affected paragraph can be retried. To refresh an older saved translation, open its paragraph actions and choose **Translate This Paragraph**. The Overview reading map links inline section headings to their source and shows four lines of each excerpt. Settings > Updates keeps the official release available after you dismiss its banner.

Version 0.2.25 recognizes inline headings and “Concluding Remarks” in translation ranges. Paragraph merges and PDF line joins preserve punctuation spacing. Models and Local AI setup show dedicated GPU memory when the driver provides a reliable value.

Version 0.2.24 fixes a silent exit when Windows passes Electron a Node-mode environment variable. The packaged reader always opens its bundled interface. Opening the app again brings its existing window forward. If opening the workspace fails, the reader displays the cause and offers a retry. See the [Windows signing and download guide](SIGNING.md) for the free unsigned preview, optional publisher verification and release tests.

In Overview the main toolbar generates a summary. In Full Translation it generates or resumes the connected translation. A completed task shows its ready state. The More menu also opens the library, terminology, and PDF re-extraction from a pasted paper or an empty workspace.

Public 0.2.21 added original-file selection for independent PDF extraction and repairs missing, corrupt or mismatched internal PDFs when reopening the original. Its public Setup upgrade and Portable recovery were checked with preserved notes, translations, labels and PDF contents.

Version 0.2.20 fixes long-paragraph chunking and adds an independent library metadata index. Formulas, links, punctuation and Unicode graphemes stay intact across model requests. Unreadable workspaces retain editable library labels, and same-ID reimport restores the original text without discarding those labels. The [release build](https://github.com/haoyunLi/PaperBridge/actions/runs/42359081106) passed 273 unit tests, 36 desktop suites and packaged startup. Both public executables were downloaded and hash-verified; a real 0.2.19→0.2.20 upgrade verified the update prompt, old-paper index migration, notes, highlights, appearance and restart. The public Portable passed the saved real-paper baseline plus actual bounded Markdown requests, damaged-workspace metadata editing and same-ID reimport. The chunking acceptance uses controlled responses; see the [AMD report](AMD_DEVICE_TEST.md) for separate real-model evidence and limits.

Version 0.2.19 saves the selected paragraph independently of the reading position, including source switches, history and structural Undo. Exports now use the saved output's language for headings and Mac-style filenames; older outputs with unknown or conflicting language records keep their text and generic names. Saved annotations now group an exact-anchor highlight and its notes into one entry, use clear source/translation labels and creation-time order, and keep full text in two-line previews. Deleting the active note synchronizes its editor; deleting a combined annotation is a single undoable action.

The [0.2.19 release build](https://github.com/haoyunLi/PaperBridge/actions/runs/42354219845) passed 259 unit tests, 36 desktop suites and packaged startup. Both public executables were downloaded and hash-verified. A real 0.2.18→0.2.19 upgrade preserved notes, highlights and reading appearance, while the published Portable retained a real paper, its saved AMD translation and unchanged PDF through a full restart. Separate fixtures verified selection/viewport independence, output-language cache preservation and annotation deletion/Undo. This acceptance did not run new model inference; see the [whole-app review](WHOLE_APP_REVIEW.md) for coverage and limits.

Version 0.2.18 gives paper titles more vertical space and up to two visible lines, with the complete title available on hover. Long Inspector content and the entire document sidebar scroll naturally; narrow sidebars scale the brand to keep it visible. Reader and Overview use consistent content insets. In very short viewports, the title becomes a single line and the Inspector opens over the workspace to keep reading space available. A narrow Document sidebar has a fixed **Close** button, including during PDF import, so its controls remain accessible with a mouse.

Version 0.2.18 also puts **Paste Text** in the sidebar. **Load Text** opens a new text paper in Overview, or restores an existing paper's saved view and edits. In builds from 0.2.166, **Ctrl+Shift+V** focuses the editor. **Ctrl+Enter** opens the paper. **Cancel** keeps a draft until you quit, and **Clear** asks before removing it. A successful load clears only the text you submitted. You can prepare the next draft while a task runs. Opening a pasted paper waits for current notes to save, including edits made during that wait; a failed save keeps the current paper available for retry.

Version 0.2.11 adds separate zoom for exact PDFs in **Paper** and **Original**. Zoom with the PDF toolbar, **Ctrl+mouse wheel**, or **Ctrl+Plus/Minus**. Press **Ctrl+0** or choose **Fit** to fit the PDF to the window. Each view remembers its zoom for the current paper. PDF annotations remain anchored while scaling, and opening a saved annotation also brings its text into view horizontally.

**Reading Appearance** in the paper toolbar updates text size, line spacing, and reading width in the text views. New workspaces and **Reset Appearance** use size 16, 5 pixels of extra line spacing, and width 920, matching the macOS defaults. Existing Windows font sizes, widths and proportional spacing remain unchanged across updates and restarts. **Use extra spacing** switches proportional spacing to a fixed extra gap. Reselect a passage to show its existing translation and explanation for the current session.

Version 0.2.16 brings the Reader and sidebar closer to the macOS layout:

- Paragraph and heading menus group translation, editing, merging and reflow. The lightbulb opens the selected paragraph in Research Inspector; choose **Explain full paragraph** there to generate a result.
- **Edit or Split** opens a **Repair Paragraph** dialog. Blank lines split the text; **Ctrl+Enter** saves and **Escape** cancels. Drafts remain isolated from background commands and delayed callbacks.
- Headings follow Reading Appearance for text size and line spacing, while preserving distinct source and translation styles. The complete outline keeps two-line titles and paragraph numbers, with a **Beginning** link when headings are absent. Expand **Document & Import** for language swapping and Ollama/MinerU status.
- Overview source links reveal the original passage. Reopened papers show **Saved on this PC** immediately. Analysis exports group Reader highlights and notes with their paragraph and keep other or unresolved annotations in an appendix; failed full-translation batches carry inline context while retaining source text.
- Scrolling a text view after opening a paper interrupts delayed location restoration, so the previous saved position cannot pull the text back after you start reading elsewhere.
- New PDF/pasted-text imports repair spaced fragments such as `re- sults` using the Mac rules while retaining compounds such as `model-based`. Complete MinerU lists and quotations avoid prose-only extraction warnings. Existing saved text and annotation positions remain intact.

The [0.2.18 release build](https://github.com/haoyunLi/PaperBridge/actions/runs/42346834301) passed 203 unit tests, 33 desktop suites and packaged startup. Both public executables were downloaded and hash-verified; an actual 0.2.16→0.2.18 installer upgrade verified the update prompt and retained the test paper, annotations and reading appearance. The public Portable build reopened a real paper with its saved AMD translation and verified title spacing, narrow-window controls and inline paste. Document & Import also retains its closed state when an import immediately starts or is cancelled. See the [whole-app review](WHOLE_APP_REVIEW.md) for evidence and remaining differences.

Version 0.2.15 adds original/translation language labels, bilingual dividers, full selected-card outlines and direct translation/setup buttons to Reader paragraphs. Compact headings keep their separate layout. Existing highlights and notes stay anchored to the passage text.

From a scanned page, **Open OCR Reader** opens the first located OCR passage on that page. **Back** restores the original PDF page and scroll position.

In version 0.2.13, **File > Export Markdown or Bundle**, **Ctrl+Shift+E**, and the export action under **More** open the appropriate save dialog. PDF and MinerU papers export to a folder with Markdown and referenced assets. Pasted text exports an analysis file with the source passages, saved translations, summary, evidence and annotations. **More > Export Options** still offers the separate Markdown editions and the portable bundle.

In a MinerU bundle, the original edition uses the stored MinerU Markdown. Translated and bilingual editions keep original wording wherever translation is unfinished and retain figures, equations and reference links. A saved structured full draft is exported using the current paragraph translations. PDF text bundles preserve the source passage when its translation is unavailable.

MinerU exports and recovered page references use the files from the saved extraction. Older workspaces reuse a local resource directory when its Markdown uniquely matches the saved source. If an attachment cannot be verified or found, the export keeps its link and reports it as missing.

Version 0.2.14 retains local files referenced by the main Markdown in new MinerU 4.x ZIP imports, including CSV and supplemental Markdown. The export rewrites their paths and preserves query strings and fragments. Attachments are limited to 256 MiB per file and 1 GiB per archive. Re-extract an older PDF as a new copy to recover attachments omitted by a previous release.

File Explorer selects the new folder when a portable bundle is ready, including the page index for a PDF bundle. PaperBridge also displays its path. If you stop page export, the files completed so far remain in the chosen destination.

Version 0.2.12 prepares PNG previews for the first 120 original pages during PDF text import, including scans and MinerU fallback. The import screen shows progress and lets you cancel without replacing the open paper. Portable Markdown export reuses completed pages across restarts and regenerates missing or damaged entries. Each bundle includes its own images and exact original PDF. Clearing saved PaperBridge data removes the page archive.

In version 0.2.15, portable page images use a 1,800-pixel longest edge and follow the PDF page crop and rotation. Existing papers regenerate older previews on the next export. The original PDF, reader zoom and saved annotations retain their existing behavior.

Version 0.2.15 also keeps the Reader display modes, search and undo above the scrolling text. Choose **Bilingual**, **Original** or **Translation** with the segmented control or arrow keys. **Ctrl+F** focuses search; **Clear search** and **Escape** return to the paragraph you were reading. That paragraph survives resizing, changing display mode during search, or closing the app with a filter active.

The Paper Library lists recently opened papers first, with their translation progress and tags. A library label changes how the paper appears in the library. The document title and export filename still use the original name.

During paragraph translation, **More > Translation Range > Prioritize current section in queue** moves the current section’s waiting blocks after the block in progress. The menu shows how many queued blocks can move. **Stop** keeps completed blocks, and **Resume Translation** retries unfinished blocks, including failures. The progress bar counts failures from the current pass. The sidebar shows the paper’s total.

AI tasks open the setup they need when the runtime, task models, or session permission are missing. Local task setup selects Ollama and the required models by default. **Choose task models** opens Models to select an installed alternative. OpenAI tasks open Models for key, model and session permission setup. Run the task after closing settings.

**Saved Terminology** prioritizes longer matching phrases in the selected language direction. Up to 24 matches guide paragraph, selection, and full translations as a dictionary. A term saved from translated text uses the reverse direction. A write failure keeps the draft or existing entry available for retry, and changing terminology leaves completed translations intact.

The current reader supports PDF drag/drop, automatic MinerU-first extraction with PDF text fallback, a separate new extraction copy, three reading modes, chapter translation with exact unfinished counts, source-checked bilingual summaries, exact Reader notes and highlights, and selection tools in Paper, Overview summaries, and Full Translation. Paper shows the exact native PDF in Original mode and the full reflowed document in Bilingual or Translation mode; Overview combines extraction review, an exact five-topic source map and optional bilingual summary like the macOS workspace. Its normalized heading rules never borrow an excerpt from the next section, and the guide includes the Mac questions, translation progress, Start Reading and View Original actions. Paper and Reader block annotations keep separate scopes and original/translation sides. Exact-PDF annotations created inside Paper are also separate from annotations in the extra Original tab. Every record renders only in its source view, carries an explicit export label, and returns to the original text and display mode; older unscoped block/PDF records remain Reader/Original annotations. When the inspector is closed, a macOS-style Quick Selection card offers translation, explanation, Amber/Cobalt/Coral highlighting, explicit highlight removal, terminology and Notes & More. Quick Selection and the expanded inspector both show lookup progress, Cancel, completion, cache-hit and local error messages. Selection translation uses at most 600 characters of surrounding context, marks that context as reference-only, and automatically retries an abnormally long short-selection result with a strict exact-selection prompt; explanations use at most 2400 context characters. Translation and explanation stay visible together; choosing another color replaces the old color for that exact selection, while removing the highlight keeps its note. Under 1400px the Research Inspector uses the macOS-style 190–340px bottom drawer with separate scrolling columns for selection and supporting content; wider windows restore the right sidebar. Legacy `blue` records remain readable as Cobalt. Independent plain-text and Markdown headings use compact bilingual rows with translation/retry, source and translation annotations, bookmarks, explanation, structure actions and translated exports; a heading followed by body text in the same paragraph stays a normal translatable paragraph. Notes update immediately, coalesce disk writes for 350 ms, preserve exact whitespace, flush when editing ends or the app closes, and retain a retryable in-memory snapshot after save failure. Reading jumps keep up to 50 Back / Forward locations in the current paper session, including tab, display mode, search, block, PDF page and per-view scroll; use the header buttons, Ctrl+[ / Ctrl+], or the Paper menu. Each paper saves its languages, models, parsing choices, explanation language and results, and inspector state; reading appearance stays global. Output caches follow their settings and source, and the last opened paper is recorded separately from library modification order. Task and save state stay above the scrolling document, and cancelled requests that finish late are ignored.

Overview summaries and Full Translation display inline highlights and support saved-note navigation. Annotation undo preserves AI outputs generated afterward. Reader navigation clears search filters, and the current translation section follows scrolling. **Export portable Markdown bundle** writes Markdown files, image assets, the unchanged original PDF, and PNG reading copies for up to the first 120 PDF pages. Analysis and bilingual exports include bookmarks, highlights, notes, source/translation sides, and review notices for changed anchors. Page images can take time and disk space on long papers. See the mapping for the remaining details.

Use **Focus Reading** in the paper toolbar or **View**, or press **Ctrl+Alt+F**, to hide both panels and restore them on exit. **Ctrl+Alt+S** toggles the document sidebar. Quick Selection lets you select result text in a scrolling area. Closing the card preserves the paper selection so you can open it in the Research Inspector.

In version 0.2.15, drag the dividers to resize the document sidebar and, in a wide window, the Research Inspector. You can also focus a divider and use the arrow keys, **Home** or **End**. Widths are kept for the current session, including when leaving Focus Reading. The saved indicator sits at the right edge above the reading area, and save errors still offer **Retry save**.

Tab to a reading area or click its text, then hold **Shift** and use the arrow keys to select. Use **Ctrl+Shift+Left/Right** to select by word or **Shift+Home/End** to select to a line boundary. The selection is available to the inspector and the usual translation and highlighting shortcuts.

**Generate summary** divides long body text into excerpts of at most 6,000 characters including paragraph labels. It consolidates claims as it reads and translates each final claim separately so the two summaries keep the same numbering. The two languages appear side by side when space permits. Expand a claim under **Check the Sources** to read its quotations or review the missing-evidence notice. Source links require a verbatim quote from the cited paragraph in the excerpt the model received. Consolidation can retain previously validated quotations. Clicking a source link opens the original block in Reader and selects the quote when it has a unique location. Back returns to the expanded claim. Editing a paragraph marks the summary stale and updates citations that can still be traced to the original passage. Undo restores the prior citations if the summary has not been replaced. A stopped or truncated regeneration leaves the saved summary available.

For MinerU documents, **Full Translation** builds a continuous draft from the Reader's translated blocks. It only sends unfinished text to the selected model. Formulas, images, tables and references keep their original content, and a failed block keeps its original text until a retry succeeds. Retrying in Reader updates the full draft and its Markdown export.

For pasted text and the selectable PDF text layer, **Full Translation** groups adjacent paragraphs into excerpts of at most 4,800 characters after protecting formulas, links and inline assets. Completed batches are saved as they finish. **Resume unfinished batches** retries failed and interrupted excerpts after stopping or reopening the app. The draft and its export show original text for unfinished excerpts, and references stay in their original language. **Regenerate** starts a fresh pass over a completed draft.

PDF text and MinerU keep separate summaries, full drafts, and annotations for each set of AI settings. Returning to a source restores its saved output and unfinished batches. A draft archived before its source was edited is available for review with a source-change notice.

When a paper uses its PDF text layer, **Paper** in Bilingual or Translation mode and **Full Translation** show a browsable original page with the text. Wide views place them side by side. Use **Open original PDF** to select and annotate the exact page. A portable bundle places the original page images and a link to the unchanged PDF before the extracted text in its reading documents, including Full Translation. If you stop rendering pages, the bundle keeps the Markdown, original PDF, and previews already saved.

PDF import shows the selected filename, elapsed time, and MinerU layout, formula and text stages. **Cancel Import** returns to the previous paper. In **MinerU only** mode a failed or unreadable result keeps the current paper and reports the cause. **MinerU preferred** keeps the original PDF and uses any selectable text when MinerU fails. The fallback reason appears again when you reopen the paper. **PDF only** reads the original and its text layer without starting MinerU. **Re-extract PDF as New Copy** uses the same import rules and preserves the saved version.

On a scanned page in Paper or Original, **Open OCR Reader** opens the saved MinerU text. If the paper is showing the PDF text layer, the button switches to MinerU. Use Back to return to the original page and reading source.

**Export portable Markdown bundle** includes figures in Markdown and HTML tables, plus available files linked from the saved MinerU output. The Markdown uses relative links to the exported files, and the result reports how many local references could not be included.

## Build and run

Requirements: Windows 10 or later, Node.js 20.19+ or 22.12+, and npm. From this folder:

```powershell
npm ci
npm run dev
```

### Check a public release on Windows x64

After `npm ci`, run `npm run verify:published` on an interactive Windows desktop with PowerShell 7 (`pwsh.exe`). To require a particular release, append its version, for example `npm run verify:published -- 0.2.170`. The check fails if the live Windows feed still points to another version.

The command downloads fresh copies of Setup and Portable into a new `test-artifacts/public-*` folder. It checks the stable GitHub release, public checksums, file sizes, SHA-256 hashes, GitHub build proof and executable versions. It records Authenticode status separately. A passing report with `NotSigned` can still trigger a Windows publisher warning.

Only Portable runs on this desktop. The check starts it without arguments in an isolated workspace, closes the guide, reopens the reader, and checks an article and its original PDF across launches. See `verification.json` in the download folder for the result. Use the clean Windows runner to exercise Setup without changing the installed app on your PC.

### Build local packages

To verify and create Windows executables:

```powershell
npm test
npm run build
npm run test:e2e
npm run test:paper-settings-e2e
npm run test:last-opened-e2e
npm run test:model-pull-e2e
npm run test:menu-state-e2e
npm run test:menu-ui-e2e
npm run test:setup-components-e2e
npm run test:onboarding-e2e
npm run test:onboarding-startup-e2e
npm run test:settings-models-e2e
npm run test:openai-settings-e2e
npm run test:import-progress-e2e
npm run test:paste-text-e2e
npm run test:short-workspace-e2e
npm run test:mineru-detect-e2e
npm run test:update-restart-e2e
npm run test:official-links-e2e
npm run test:reader-review-e2e
npm run test:reading-history-e2e
npm run test:heading-parity-e2e
npm run test:note-autosave-e2e
npm run test:task-isolation-e2e
npm run test:markdown
npm run test:reopen-mineru
npm run dist
npm run test:packaged
node tests/installer-e2e.cjs --preflight
```

Packaging verifies every file in `app.asar` against its recorded SHA-256 before building either EXE. A damaged archive or an unexpected application entry point stops the build. The release workflow also opens the actual GUI with only Windows system directories on `PATH`. [Archive check](scripts/verify-app-archive.cjs) · [Normal launch check](tests/launch-distribution.ps1)

The NSIS installer and portable executable appear in `release/` as `PaperBridge-Windows-<version>-x64-Setup.exe` and `PaperBridge-Windows-<version>-x64-Portable.exe`. The installer uses the per-user default directory to stay within the NSIS update path limit. GitHub Actions uploads both executables and their SHA-256 checksums. A `windows-vX.Y.Z` tag that matches the package version publishes the same four files to a dedicated Windows Release. The repository's Latest release remains the macOS download.

Build before running the Electron suites, which load `dist/`. Each regression suite uses an isolated workspace under `test-artifacts/`. The service-based regression tests use a local fake Ollama server or controlled IPC; real model and hardware checks are separate. The opt-in [real NSIS lifecycle test](tests/installer-e2e.md) installs only after a read-only safety preflight, then checks first install, same-version reinstall, saved-paper recovery, uninstall and retained local data.

For an opt-in device check, `npm run test:live-ocr` generates an image-only PDF, imports it through the app with MinerU, translates an OCR paragraph with local Ollama, and verifies that Original can return to the OCR Reader. It requires the managed MinerU Python environment, a running Ollama service, and `translategemma:4b` (or `PAPERBRIDGE_LIVE_MODEL`). The [AMD device report](AMD_DEVICE_TEST.md) records results from an RX 7800 XT; the latest [whole-app review](WHOLE_APP_REVIEW.md#验证范围) includes another successful real OCR and GPU translation run. Complex real-world scans and NVIDIA devices still require separate checks.

## Updates

For subsequent tagged releases the workflow refreshes the project homepage after the public Windows downloads pass and their checksums appear in the update feed. The homepage links directly to the tested Setup and Portable files. Re-running an older release keeps the newer download links.

PaperBridge checks for Windows updates at startup and once per day while open after a successful check. It first reads the project’s Windows update feed, which is refreshed after both public executables pass their download and launch tests. If the feed is unavailable, it checks the official GitHub Releases API for `windows-vX.Y.Z` releases. Failed network requests can retry at the next hourly check. A validated newer-release result is cached locally, rechecked against the current app version, and remains visible after restart; stale cached availability remains visible if a later refresh fails. Settings lets you turn off automatic checks or select **Check now**. Choose **Download installer** or **Download portable update** to download your edition. PaperBridge checks the file size and SHA-256 against the release. Installed copies offer **Open installer**, which checks the downloaded file again and opens the standard Windows setup wizard. Portable copies offer **Close and show portable update**. PaperBridge saves your work, closes the old reader and selects the verified file in File Explorer. Double-click that file to open the new version. Starting with 0.2.154, **Restart in updated portable** in Settings → Updates asks Windows to open the verified copy directly. If Windows requests confirmation, check the taskbar. Both editions also offer **Show downloaded update** to locate the file while keeping the reader open, including after restarting offline. You can enable **Download new Windows releases in the background** to fetch verified files automatically. When a release lacks checksum metadata, the download action opens the official download in your browser. When the release only contains an installer, portable users can review the available files on GitHub. Mac releases use a separate tag and are ignored. The update request contains the app version and standard network metadata; no paper, note, or translation content is sent. A Windows release tag must match the version in `windows/package.json`; the GitHub workflow checks this before publishing its installer.

## Local AI and GPU acceleration

First launch opens a six-step **Getting Started** guide: introduction, Ollama, translation model, optional MinerU, optional assistant model, and readiness summary. The guide saves its page, supports skipping, and can be reopened from Settings or the Help menu. Downloads start only after you click their button; running setup or model downloads keep the guide open until completion or cancellation. The final step can open a PDF or load a practice paper.

The guide and **Settings > Local AI** have the Mac app's three TranslateGemma sizes (4B/12B/27B) and six optional assistants, with download estimates and installed/selected states. The starting suggestion uses system RAM and the largest reliable dedicated GPU memory reading. The estimate leaves 20% of that adapter’s memory for context and runtime. If its dedicated capacity is unknown, the guide uses system RAM. Ollama reports the model’s actual CPU and GPU memory use after loading. Choosing an assistant applies it to summary, explanation and quick lookup. Choosing a translation model preserves installed specialist assistants and updates roles that followed the previous translation model or are missing locally.

Open **Local AI setup** from the sidebar or Settings to choose Ollama, task models, and MinerU. **Install missing components** retains working components. Model downloads start or install Ollama if needed. **Repair / update MinerU** checks the new runtime before removing the previous managed environment. A failed or cancelled check restores the previous installation. Once the parser is ready, cancelling optional model preloading keeps the parser installed. MinerU can require several gigabytes. Windows and your graphics vendor manage GPU drivers.

Settings is split into Local AI, Parsing, Models, Reading, Updates and Local Data. It supports manual model download with streaming progress, cancellation and retry, four independent task-model selectors, reading language/chunk/appearance controls, and hardware/runtime status. Download status remains visible when switching tabs. Manual downloads and one-click installation cannot run concurrently. Component-selection and repair/cancellation flows have automated tests with controlled installation responses; the existing RX 7800 XT installation was retained during this review.

PaperBridge connects to Ollama over loopback. The default is `http://localhost:11434`. Settings also accepts local HTTP or HTTPS endpoints such as `https://papers.localhost/ollama`. HTTPS uses trusted certificates and checks the requested hostname. Start a custom reverse proxy separately; the default address supports one-click Ollama installation. Reading, notes, bookmarks, and the original PDF do not require Ollama. The manual [Ollama for Windows](https://ollama.com/download/windows) path remains available.

Ollama selects a supported CPU or GPU backend. On Windows this can include NVIDIA, supported AMD ROCm devices, and Vulkan-capable GPUs. **Settings > Graphics acceleration** lists the video adapters and NVIDIA driver tool when available. After a model runs, **Check** reports the VRAM allocation returned by Ollama's `/api/ps`. The presence of a GPU alone does not prove that a model ran on it. See [Ollama hardware support](https://docs.ollama.com/gpu) and the [running-model API](https://docs.ollama.com/api/ps).

MinerU is optional. On Windows x64, setup installs MinerU 4.1.7 with ONNX when the legacy NVIDIA CUDA path is unavailable. MinerU 4.1 uses DirectML or CPU for local Basic-tier parsing and OCR. On a fresh installation with an eligible NVIDIA CUDA driver, setup retains the MinerU 3.4.5 path with matching PyTorch CUDA wheels. Settings in 0.2.97 shows the maximum CUDA version supported by the driver. [NVIDIA system management documentation](https://docs.nvidia.com/deploy/nvidia-smi/index.html) A working installation is reused, and Repair / update can upgrade an older non-CUDA managed installation. Setup verifies the uv checksum, installs a private Python environment, checks the parser, preloads the selected models, and restores the previous environment if activation fails. [MinerU Windows runtime guide](https://opendatalab.github.io/MinerU/quick_start/) · [Legacy CUDA guide](https://pytorch.org/get-started/locally/)

MinerU paragraphs with a verified page show their page in Reader. **Compare Original** opens the page where the passage begins. New MinerU 4.x extractions keep page metadata from the same local run. Older papers can recover pages from their matching extraction files or a unique passage in the saved PDF text layer. When the page remains unknown, comparison opens at the current PDF page. [MinerU output formats](https://opendatalab.github.io/MinerU/reference/output_files/)

**Settings > Parsing > Use Auto-Detect** checks the managed installation, `PATH` and Python’s standard per-user installation and package directories. It checks the runtime behind each compatible launcher and can reuse a working installation if an earlier one fails. An explicit `mineru.exe` path takes precedence. Supported parsers are 3.x and 4.1+ within the 4.x series, with `mineru-kit.exe` beside the 4.x launcher. **Auto** uses MinerU's device selection. **Compatibility mode** selects ONNX CPU on 4.x or the legacy pipeline on 3.x. PaperBridge invokes the local MinerU 4.x CLI for all pages and keeps its configuration in the private tools directory with telemetry disabled. The Graphics acceleration panel shows which adapter MinerU would select in Auto, separately from Ollama model VRAM.

## Optional OpenAI provider

Ollama remains the default. Under **Settings > Models**, you may explicitly choose **OpenAI (Online)**, save your own API key, select separate translation, summary, explanation and quick-lookup model IDs, and enable permission for the current app session. No paid model is selected automatically, there is no automatic cloud fallback, and permission is never restored after restart. Switching provider/model/style keeps earlier output variants so they can be restored later without re-enabling online access.

The key is encrypted for the current Windows account through Electron `safeStorage` / Windows DPAPI and is never stored in settings, papers, or exports. OpenAI requests use the official Responses API with `store: false`; redirects, partial responses, refusals and malformed output are rejected. `store: false` does not guarantee zero retention. Selection requests send the selected text, bounded nearby context, paper title and matching terms; whole-paper tasks send extracted text in batches. PaperBridge does not upload PDF files or image bytes. API usage is billed separately from ChatGPT. Clearing PaperBridge workspaces retains the separately managed key; remove it explicitly in Models.

## Data location and privacy

Papers, source PDF copies, translations, notes, and settings are stored in PaperBridge's local Electron user-data directory under `%APPDATA%`. JSON saves keep one readable `.backup` copy. The original source file is copied into the workspace, so moving or deleting the imported file does not remove the saved PDF. **Settings > Remove all saved PaperBridge data** clears saved workspaces, settings, and terminology while retaining copied original PDFs and the separately encrypted OpenAI key. No cloud account is required for local use. Development runs use the separate **PaperBridge Dev** user-data directory so they do not reuse the installed app's workspace.

## Development layout

- `electron/` — native dialogs, secure local storage, MinerU process, Ollama IPC, GPU inventory.
- `src/` — reader, PDF.js original PDF, translation, summary, library, annotations, settings.
- `tests/` — unit tests, isolated Electron workflow suites, packaged startup checks, and opt-in real Ollama/MinerU device tests.
- `assets/` — Windows icon generated from the macOS brand mark with `node scripts/make-icon.cjs`.

Keep macOS and Windows in this repository, with separate platform folders and build jobs. Shared behavior can migrate into cross-platform packages once both ports are stable.
