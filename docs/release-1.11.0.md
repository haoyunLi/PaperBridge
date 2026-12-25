# PaperBridge 1.11.0 for Mac

Open a paper, find the passage you need, and return to it after checking a table or looking up a term. You can start with a practice paper before you install a model.

## Reading and notes

- Paste an abstract with Shift–Command–V or open a PDF. The incoming paper's name and progress appear as soon as import starts. Cancelling keeps the previous paper and its notes.
- Search both languages with Command–F. Use Command–G to move between matching paragraphs, then **Show in Context** to read around a match. Command–[ returns to the same result.
- Follow numbered figures, tables and tagged equations from a Reader paragraph when the structured source provides a unique match. Ambiguous numbers stay as plain text.
- Press Shift–Command–N on a selection to write a note. Remove a highlight without deleting the note. Narrow windows put the inspector below the paper.
- Find a paper by title, tag or progress with Shift–Command–L. PaperBridge preserves a local copy of each paper's reading state and reports save failures.

## Translation

- **Full Translation** now translates groups of passages in context while keeping Reader translations separate. Structured Markdown exports include the independent full translation when available. Formulas and resource blocks stay in place.
- Older full translations remain readable. Choose **Translate in Context** to request a fresh pass. If the structure cannot be matched, PaperBridge keeps the original passage or your previous complete version.
- Lookups use the selected occurrence of a repeated word. Changing the explanation language leaves an existing translation available.

Ollama is the default. OpenAI is optional, needs permission each session and can incur separate API charges. Reading, searching, highlighting and notes work without a model.

## Install

Requires macOS 14 or later on Apple silicon or Intel. Download [PaperBridge.dmg](https://github.com/haoyunLi/PaperBridge/releases/latest/download/PaperBridge.dmg) and drag PaperBridge into Applications, or choose **PaperBridge → Check for Updates**. Windows preview downloads follow a separate release channel.
