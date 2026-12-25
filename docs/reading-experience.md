# Reading with PaperBridge 1.11.0 for Mac

## A first session

Open a PDF, drop one on the window, paste an abstract, or choose **Try a Practice Paper**. You can skip model setup. The practice paper contains fictional examples and makes no inference request when opened. Open an excerpt in the reading map to see its source. If the paper has no identifiable headings, check the opening passage or the original document.

| Goal | Action | Expected result |
| --- | --- | --- |
| Read text from another app | ⇧⌘V, paste, then ⌘Return | The opening text becomes the local library title. Cancel keeps the draft until quit. |
| Find a passage | ⌘F, then ⌘G or ⇧⌘G | Search both languages. Counts refer to matching paragraphs, including duplicates. |
| Read around a match | Show in Context, then ⌘[ | Return to the same search result and display mode. Done leaves the filtered list. ⌘] goes forward. |
| Follow a source reference | Select a numbered link beneath a paragraph, then ⌘[ | The original table, figure or tagged formula opens. Return restores the source paragraph or search result. Ambiguous labels have no link. |
| Take a note | Select text and press ⇧⌘N | Focus the note editor. Typing saves automatically. Check the save status before leaving. |
| Switch papers | ⇧⌘L, search by title or tags, then Return on a single result | Reopen the saved paper with its annotations and position. The pencil edits its local title and tags. |
| Check a source | Open the Paper view or View Original | For an archived PDF, compare the original pages. Pasted text has no original PDF. |
| Make space | ⌃⌘S or ⇧⌘I | Toggle the document sidebar or inspector. Below 1400 points, the inspector opens beneath the reader. |

Search markings are temporary. Saved highlights and notes belong to the exact passage and document. A passage that no longer has an unambiguous anchor keeps its note for review. A model change can hide earlier translations until you restore their provider and settings. Choosing OpenAI requires explicit session permission and can incur charges. A saved paper cannot grant permission.

## Translation and recovery

**Full Translation** works across paragraphs. In a MinerU document it carries source structure, protected formulas and figure paths through a separate pass. Existing results from an earlier release are preserved until you choose **Translate in Context** and a new result succeeds. The export bundle includes the independent full translation when available. Keep the resource folder beside the exported Markdown.

Resume validation starts with 30 saved paragraphs and 75 pending or failed paragraphs. The simulated service must receive exactly 75 requests for the 105-paragraph paper and none on another reopen. The tests also make the model archive unwritable. A failed change must retain settings and results. After retry, switching back or undoing an edit must use the correct model’s translations, summaries and full text.

## Recovery checks

Use disposable data. Start with a practice paper A, add a note, and begin importing B. The incoming filename should appear immediately. Translation and explanation shortcuts must not act on the old selection. Cancel to restore A. Reopen B, switch providers with simulated responses, then restart twice and recheck the notes, display mode and provider-specific translations. Verify that a failed final save prevents switching. A damaged recent-workspace file must not roll back a healthy paper identified by the same library ID.

## Local verification

The scripts create temporary fixtures. Use Xcode's macOS tools and a logged-in graphical session for WebKit and AppKit checks.

```sh
./test_text_processing.sh
./test_openai_client.sh
./test_reading_reliability.sh
./test_reader_search.sh
./test_selection_lookup.sh
./test_workspace_store.sh
./test_markdown_interaction.sh
./check_layout.sh
```

The layout tool prints a temporary image directory. Inspect the empty state, onboarding, an active search, the note drawer, a wide inspector, long titles, Chinese text and the library. Check both sides of the 1400-point threshold. The PNGs use real SwiftUI views in offscreen windows. Inactive system controls can look different in a foreground window. Also use the app to verify focus, keyboard navigation and restart.

Debug builds normally target `~/Applications/PaperBridge Dev.app`. **A separate bundle ID alone does not isolate saved papers.** For a manual test, close the development instance and run the following with a fresh workspace. Keep the printed path to reopen the same test data later. Release builds ignore this Debug-only flag.

```sh
test_root="$(mktemp -d "${TMPDIR:-/tmp}/PaperBridgeTrial.XXXXXX")"
echo "$test_root"
open -n "$HOME/Applications/PaperBridge Dev.app" --args --paperbridge-workspace "$test_root" -SUEnableAutomaticChecks NO -SUHasLaunchedBefore YES
```

In a Debug build, append `--paperbridge-test-welcome` to the isolated launch command to exercise the setup sheet without changing the saved onboarding revision. To open the table-link example from the layout run, pass an unused fixture path to the script.

```sh
demo="$(mktemp -d)"
./check_layout.sh "$demo/images" --copy-fixture "$demo/reader"
open -n "$HOME/Applications/PaperBridge Dev.app" --args --paperbridge-workspace "$demo/reader" -SUEnableAutomaticChecks NO
```

## Measuring the reader

```sh
./benchmark_reading.sh
./test_reader_search.sh --benchmark
./test_workspace_store.sh --benchmark
```

Use the same fixture, optimization settings, and machine for comparisons. The 1200-paragraph test reports five-run medians. A local Apple M2 Pro run compared commit `4e20c98` with this checkout. Analysis took 463.6 ms before and 8.7 ms after. Reading the bilingual preview 20 times took 25.08 ms before and 0.023 ms after with caching. Both runs produced the same check value. Most of the synthetic paragraphs are complete sentences. Tables, extraction errors and long equations will have different costs.

The search benchmark reports submission time, first-result latency and subsequent reads separately. The save benchmark includes the queue flush and three file destinations. Neither measures PDF parsing, model generation, frame rate or application launch. Model and Keychain regressions use local test doubles.
