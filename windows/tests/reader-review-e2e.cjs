const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { launchTestReader } = require('./launch-test-reader.cjs');

const model = 'paperbridge-reader-review:1b';
const translated = '原位机制促进翻译质量，并检查准确的术语边界。';
const resultA = 'EXPLANATION_FOR_ALPHA_MUST_NOT_APPEAR_FOR_BETA';
const resultB = 'Explication française du contrôle bêta.';
const longContext = ' Additional background describes the study design, measurement procedure, data interpretation, and carefully stated research limitations.'.repeat(24);

async function waitFor(predicate, label, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try { if (await predicate()) return; } catch { /* The app may still be saving. */ }
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function selectText(page, selector, quote, preview = '.inspector blockquote') {
  await page.locator(selector).scrollIntoViewIfNeeded();
  await page.evaluate(({ selector, quote }) => {
    const host = document.querySelector(selector);
    const text = host?.textContent || '';
    const offset = text.indexOf(quote);
    if (offset < 0 || offset !== text.lastIndexOf(quote)) throw new Error(`Selection fixture is not unique: ${quote}`);
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let cursor = 0;
    let started = false;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const end = cursor + node.textContent.length;
      if (!started && offset < end) { range.setStart(node, offset - cursor); started = true; }
      if (started && offset + quote.length <= end) { range.setEnd(node, offset + quote.length - cursor); break; }
      cursor = end;
    }
    const selected = window.getSelection(); selected.removeAllRanges(); selected.addRange(range);
    host.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  }, { selector, quote });
  await page.waitForFunction(({ preview, quote }) => document.querySelector(preview)?.textContent === quote, { preview, quote });
}

async function run() {
  const root = path.resolve(__dirname, '..');
  const artifacts = path.join(root, 'test-artifacts');
  const workspace = path.join(artifacts, 'reader-review-workspace');
  if (!path.resolve(workspace).startsWith(path.resolve(artifacts) + path.sep)) throw new Error('Unexpected test workspace path');
  fs.mkdirSync(artifacts, { recursive: true });
  fs.rmSync(workspace, { recursive: true, force: true });
  fs.mkdirSync(path.join(workspace, 'papers'), { recursive: true });

  const requests = [];
  let heldA;
  const queueBlocks = [
    { text: 'Abstract', heading: true, status: 'ok', translation: '摘要' },
    { text: 'Queue opening paragraph describes the first experimental batch.' },
    { text: 'Methods', heading: true, status: 'ok', translation: '方法' },
    { text: `Queue methods paragraph documents an earlier failed translation.${longContext}`, status: 'failed', error: 'Historical failure' },
    { text: 'Results', heading: true },
    { text: `Queue result paragraph presents a held response.${longContext}` },
    { text: 'Conclusion', heading: true, status: 'ok', translation: '结论' },
    { text: 'Queue closing paragraph summarizes the study results.' }
  ].map((block, index) => ({ id: index + 1, status: 'pending', translation: '', ...block }));
  const queueRequests = [];
  const closingLookups = [];
  let queuePhase = '';
  const ollama = http.createServer((request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.url === '/api/tags') return response.end(JSON.stringify({ models: [{ model }] }));
    if (request.url === '/api/ps') return response.end(JSON.stringify({ models: [] }));
    if (request.url !== '/api/generate') { response.statusCode = 404; return response.end('{}'); }
    let body = '';
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => {
      try {
        const payload = JSON.parse(body);
        requests.push(payload);
        const reply = output => { if (!response.destroyed) response.end(JSON.stringify({ response: output, done: true })); };
        if (queuePhase === 'priority' && payload.prompt.includes('Selected text:\nQueue closing paragraph\n')) {
          const lookup = { release: () => reply('Explanation of the closing paragraph.') };
          closingLookups.push(lookup);
          response.on('close', () => { if (!response.writableEnded) lookup.aborted = true; });
          return;
        }
        if (queuePhase === 'priority' && payload.prompt.includes('glossary entry: Queue opening paragraph\n')) {
          return reply('开篇段落');
        }
        const block = queuePhase && queueBlocks.find(item => payload.prompt.endsWith(`\n${item.text}`));
        if (block) {
          const item = { id: block.id, release: () => reply(`段落 ${block.id} 的译文。`) };
          queueRequests.push(item);
          response.on('close', () => { if (!response.writableEnded) item.aborted = true; });
          if ((queuePhase !== 'resume' && block.id === 2) || (queuePhase === 'priority' && block.id === 6)) return;
          if ((queuePhase === 'priority' && block.id === 5) || (queuePhase === 'resume' && block.id === 8)) {
            response.statusCode = 500;
            return response.end('{"error":"Fixture translation failure"}');
          }
          return item.release();
        }
        if (payload.prompt.includes('Selected text:\nAlpha mechanism\n')) {
          heldA = { payload, release: () => reply(resultA) };
        } else if (payload.prompt.includes('Selected text:\nBeta control\n')) reply(resultB);
        else if (payload.prompt.includes('Selected text:\n原位机制\n')) reply('A mechanism studied in its original location.');
        else if (payload.prompt.includes('原位机制') && payload.system.startsWith('You are a precise academic selection translator.')) reply('in situ mechanism');
        else reply(translated);
      } catch (error) { response.statusCode = 400; response.end(JSON.stringify({ error: error.message })); }
    });
  });
  await new Promise(resolve => ollama.listen(0, '127.0.0.1', resolve));
  const settings = {
    ollamaBaseURL: `http://127.0.0.1:${ollama.address().port}`,
    translationModel: model, summaryModel: model, explainModel: model, quickLookupModel: model,
    sourceLanguage: 'English', targetLanguage: 'Simplified Chinese',
    autoCheckUpdates: false, onboardingCompletedVersion: 1, pdfExtractionMode: 'pdfOnly', maxParagraphChars: 10000
  };
  const id = crypto.createHash('sha256').update('PaperBridge reader review regression fixture').digest('hex');
  const document = {
    id, name: 'Reader review fixture', type: 'text', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    taskSettings: settings, explanationLanguage: 'English', inspectorOpen: true, extraction: 'Pasted text',
    position: { block: 2, tab: 'Reader', displayMode: 'bilingual' },
    blocks: [
      { text: 'Abstract', heading: true },
      { text: `Alpha mechanism improves translation quality and checks exact term boundaries.${longContext}` },
      { text: 'Methods', heading: true },
      { text: `Beta control measures repeatability across local language model runs.${longContext}` },
      { text: 'Conclusion', heading: true },
      { text: 'Gamma result preserves every local research annotation and completed translation.' }
    ].map((block, index) => ({ id: index + 1, translation: '', status: 'pending', ...block }))
  };
  const paperPath = path.join(workspace, 'papers', `${id}.json`);
  const queueId = crypto.createHash('sha256').update('PaperBridge translation queue fixture').digest('hex');
  const queuePath = path.join(workspace, 'papers', `${queueId}.json`);
  const glossaryPath = path.join(workspace, 'glossary.json');
  const readPaper = () => JSON.parse(fs.readFileSync(paperPath, 'utf8'));
  const readTerms = () => JSON.parse(fs.readFileSync(glossaryPath, 'utf8'));
  fs.writeFileSync(path.join(workspace, 'settings.json'), JSON.stringify(settings));
  fs.writeFileSync(paperPath, JSON.stringify(document));
  fs.writeFileSync(queuePath, JSON.stringify({ ...document, id: queueId, name: 'Translation queue fixture', blocks: queueBlocks, position: { ...document.position, block: 1 } }));
  fs.writeFileSync(path.join(workspace, 'last-paper.json'), JSON.stringify({ id }));

  let app;
  let page;
  const launch = () => launchTestReader({ cwd: root, env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: workspace }, timeout: 30000 });
  try {
    app = await launch();
    page = await app.firstWindow();
    await page.setViewportSize({ width: 1320, height: 900 });
    await page.locator('#block-2').waitFor({ timeout: 20000 });
    await page.waitForFunction(() => document.querySelector('.title-wrap p')?.textContent.includes('English → Simplified Chinese'));

    const bodyCard = page.locator('#block-2');
    assert.equal(await bodyCard.locator('.reader-source-side .reader-language-label strong').innerText(), 'ORIGINAL');
    assert.equal(await bodyCard.locator('.reader-source-side .reader-language-label span').innerText(), 'English');
    assert.equal(await bodyCard.locator('.reader-translation-side .reader-language-label span').innerText(), 'Simplified Chinese');
    assert.equal(await bodyCard.locator('.reader-side-divider').isVisible(), true);
    assert.equal(await bodyCard.locator('.reader-block-number').innerText(), '02');
    assert.equal(await bodyCard.locator('.source-text').textContent(), document.blocks[1].text, 'language labels must stay outside annotation text');
    assert.equal(await page.locator('#block-1 .reader-language-label').count(), 0, 'headings keep their compact layout');

    // A bookmark undo must not restore a whole-paper snapshot from before AI work.
    await page.locator('#block-2 button[title="Bookmark"]').click();
    await page.locator('#block-2 button.bookmarked').waitFor();
    await bodyCard.getByRole('button', { name: 'Translate Paragraph', exact: true }).click();
    await page.locator('#block-2 .translation-text.done').waitFor({ timeout: 15000 });
    assert.equal(await page.locator('#block-2 .translation-text.done').innerText(), translated);
    assert.equal(await bodyCard.locator('.reader-translation-side.translated').count(), 1);
    await page.locator('.undo-button').click();
    assert.equal(await page.locator('#block-2 button.bookmarked').count(), 0);
    assert.equal(await page.locator('#block-2 .translation-text.done').innerText(), translated);
    await waitFor(() => {
      const saved = readPaper().blocks[1];
      return !saved.bookmark && saved.status === 'ok' && saved.translation === translated;
    }, 'bookmark undo and retained translation to persist');

    // Directory navigation must clear a filter that would otherwise hide its target.
    await page.locator('.search').fill('Alpha mechanism');
    await page.waitForFunction(() => document.querySelectorAll('.reader-list .block').length === 1);
    await page.locator('.sidebar .outline-row').filter({ hasText: 'Methods' }).click();
    await page.waitForFunction(() => document.querySelector('.search')?.value === '' && document.querySelectorAll('.reader-list .block').length === 6);
    assert.equal(await page.locator('#block-3').isVisible(), true);

    // A delayed lookup of A must never be shown under a newly selected passage B.
    await page.locator('#block-2 .source-text').click();
    await page.getByLabel('Explanation language').selectOption('French');
    await page.evaluate(() => {
      window.__readerReviewWrongResults = [];
      window.__readerReviewObserver = new MutationObserver(() => {
        const selected = document.querySelector('.inspector blockquote')?.textContent;
        const result = document.querySelector('.inspector-result.explain')?.textContent || '';
        if (selected === 'Beta control' && result.includes('EXPLANATION_FOR_ALPHA')) window.__readerReviewWrongResults.push(result);
      });
      window.__readerReviewObserver.observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await selectText(page, '#block-2 .source-text', 'Alpha mechanism');
    await page.locator('.action-grid').getByRole('button', { name: 'Explain', exact: true }).click();
    await waitFor(() => heldA, 'delayed Alpha explanation request');
    assert.match(heldA.payload.prompt, /Explain the selected academic text in French\./);
    await selectText(page, '#block-4 .source-text', 'Beta control');
    await page.locator('.task-progress').waitFor({ state: 'detached' });
    assert.equal(await page.locator('.inspector-result.explain').count(), 0);
    heldA.release();
    await page.locator('.action-grid').getByRole('button', { name: 'Explain', exact: true }).click();
    await page.locator('.inspector-result.explain p').getByText(resultB, { exact: true }).waitFor({ timeout: 15000 });
    const betaRequest = requests.find(item => item.prompt.includes('Selected text:\nBeta control\n'));
    assert.ok(betaRequest, 'Beta must receive its own explanation request');
    assert.match(betaRequest.prompt, /Explain the selected academic text in French\./);
    assert.deepEqual(await page.evaluate(() => window.__readerReviewWrongResults), []);
    assert.equal(await page.locator('.inspector-result.explain p').innerText(), resultB);

    // A term saved from the translated column uses the reverse language pair.
    await selectText(page, '#block-2 .translation-text', '原位机制');
    const lookupPanel = page.locator('.inspector');
    const lookupButton = name => lookupPanel.getByRole('button', { name, exact: true });
    assert.equal(await lookupButton('Translate').getAttribute('title'), 'Translate only the selected text into English');
    assert.equal(await lookupButton('Explain').getAttribute('title'), 'Explain the selection in French');
    await lookupButton('Translate').click();
    const translationText = lookupPanel.locator('.inspector-result.translate p');
    const explanationText = lookupPanel.locator('.inspector-result.explain p');
    await translationText.getByText('in situ mechanism', { exact: true }).waitFor({ timeout: 5000 });
    await lookupButton('Explain').click();
    await explanationText.getByText('A mechanism studied in its original location.', { exact: true }).waitFor({ timeout: 5000 });
    const lookupLanguage = lookupPanel.locator('.lookup-language');
    const previousCalls = requests.length;
    await lookupLanguage.selectOption('Italian');
    assert.equal(await lookupButton('Explain').getAttribute('title'), 'Explain the selection in Italian');
    assert.equal(await explanationText.count(), 0);
    assert.equal(await translationText.innerText(), 'in situ mechanism');
    await lookupButton('Translate').click();
    await lookupLanguage.selectOption('French');
    assert.equal(await explanationText.innerText(), 'A mechanism studied in its original location.');
    assert.equal(requests.length, previousCalls, 'changing the explanation language never resubmits the translation');
    await page.getByPlaceholder('Approved translation').fill('in situ mechanism');
    await page.getByRole('button', { name: 'Save term', exact: true }).click();
    await waitFor(() => readTerms().length === 1 && readTerms()[0].target === 'in situ mechanism', 'first reverse-direction term');
    assert.deepEqual(readTerms()[0], { source: '原位机制', target: 'in situ mechanism', sourceLanguage: 'Simplified Chinese', targetLanguage: 'English' });
    await translationText.waitFor({ state: 'detached', timeout: 5000 });
    assert.equal(await explanationText.innerText(), 'A mechanism studied in its original location.');
    assert.equal(requests.length, previousCalls, 'the saved term only invalidates translation');
    await page.getByPlaceholder('Approved translation').fill('spatial mechanism');
    await page.getByRole('button', { name: 'Save term', exact: true }).click();
    await waitFor(() => readTerms().length === 1 && readTerms()[0].target === 'spatial mechanism', 'replacement of the same reverse-direction term');
    await page.getByRole('button', { name: 'Saved Terminology', exact: true }).click();
    await page.getByRole('heading', { name: 'Saved Terminology', exact: true }).waitFor();
    assert.equal(await page.locator('.term-row').count(), 1);
    assert.match(await page.locator('.term-row').innerText(), /Simplified Chinese → English/);
    assert.match(await page.locator('.term-row').innerText(), /spatial mechanism/);
    await page.locator('.modal-head .icon-button').click();

    // Scrolling alone must update the section used by the translation range menu.
    const scrollToBlock = async blockId => {
      await page.evaluate(id => {
        const host = document.querySelector('.main-scroll');
        const block = document.querySelector(`#block-${id}`);
        host.scrollTo({ top: host.scrollTop + block.getBoundingClientRect().top - host.getBoundingClientRect().top + 20, behavior: 'instant' });
      }, blockId);
      await waitFor(() => readPaper().position?.block === blockId, `scroll position for block ${blockId}`);
    };
    const assertCurrentSection = async title => {
      await page.getByRole('button', { name: 'More ···', exact: true }).click();
      await page.getByRole('button', { name: 'Translation Range', exact: true }).click();
      await page.getByRole('button', { name: new RegExp(`^Current section: ${title}`) }).waitFor();
      await page.locator('.modal-head .icon-button').click();
    };
    await page.keyboard.press('Escape');
    await scrollToBlock(2);
    await assertCurrentSection('Abstract');
    await scrollToBlock(4);
    await assertCurrentSection('Methods');

    // Highlight-only reading records and bookmarks must survive both export routes.
    await page.locator('#block-4 button[title="Bookmark"]').click();
    await selectText(page, '#block-4 .source-text', 'Beta control');
    await page.locator('.inspector button[title="Amber highlight"]').click();
    await waitFor(() => {
      const saved = readPaper();
      return saved.blocks[3].bookmark && saved.blocks[3].highlights?.some(item => item.text === 'Beta control');
    }, 'highlight-only reading record');
    assert.equal(readPaper().blocks.reduce((count, block) => count + (block.notes?.length || 0), 0), 0);
    await app.evaluate(({ ipcMain }) => {
      global.__readerReviewExports = [];
      ipcMain.removeHandler('markdown:export');
      ipcMain.handle('markdown:export', (_event, payload) => {
        global.__readerReviewExports.push(payload);
        return `${payload.name}.md`;
      });
    });
    for (const label of ['Summary, sources and notes', 'Bilingual Markdown']) {
      await page.getByRole('button', { name: 'More ···', exact: true }).click();
      await page.locator('.modal').getByRole('button', { name: 'Export Options…', exact: true }).click();
      await page.locator('.modal').getByRole('button', { name: label, exact: true }).click();
      await page.locator('.modal').waitFor({ state: 'detached' });
    }
    const exports = await app.evaluate(() => global.__readerReviewExports);
    assert.equal(exports.length, 2);
    assert.equal(exports[0].name, 'Reader review fixture_bilingual');
    assert.equal(exports[1].name, 'Reader review fixture_bilingual_en_zh-Hans');
    const analysis = exports[0].content;
    const paragraphFour = analysis.split('### Paragraph 4\n\n')[1].split('\n\n### Paragraph 5')[0];
    assert.match(paragraphFour, /^> Bookmarked in PaperBridge\n\n#### Original\n\nBeta control/);
    const paragraphTwo = analysis.split('### Paragraph 2\n\n')[1].split('\n\n### Paragraph 3')[0];
    assert.match(paragraphTwo, /^#### Original English\n\nAlpha mechanism/);
    assert.match(paragraphTwo, /#### Translation \(Simplified Chinese\)/);
    assert.match(paragraphFour, /#### Highlights and Notes\n\n##### Reader · Block 4 · source · amber\n\n> Beta control/);
    assert.doesNotMatch(analysis, /\n## (Bookmarks|Highlights|Notes)\n/);
    assert.match(exports[1].content, /## Bookmarks\n\n- Block 4: Beta control/);
    assert.match(exports[1].content, /## Highlights\n\n### Reader · Block 4 · source · amber\n\n> Beta control/);
    assert.match(exports[1].content, /## Notes\n\nNone saved\./);

    const sourceQuote = 'Alpha mechanism';
    const translationQuote = '原位机制';
    await selectText(page, '#block-2 .source-text', sourceQuote);
    await page.locator('.inspector button[title="Amber highlight"]').click();
    await selectText(page, '#block-2 .translation-text.done', translationQuote);
    await page.locator('.inspector button[title="Cobalt highlight"]').click();
    await waitFor(() => readPaper().blocks[1].translationHighlights?.some(item => item.text === translationQuote), 'saved translated highlight');
    const beforeEdit = readPaper().blocks[1];
    await page.locator('#block-2').getByRole('button', { name: 'Paragraph actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Reflow at Full Sentences', exact: true }).click();
    const sourceHighlight = page.locator('.annotation-row').filter({ hasText: sourceQuote });
    const translatedHighlight = page.locator('.annotation-row').filter({ hasText: translationQuote });
    await translatedHighlight.getByText(/source changed, review needed/).waitFor();
    assert.doesNotMatch(await sourceHighlight.innerText(), /review needed/);
    await waitFor(() => {
      const blocks = readPaper().blocks;
      return blocks.length > document.blocks.length && blocks[1].translationHighlights?.[0]?.needsReview &&
        blocks[1].translationHighlights[0].id === beforeEdit.translationHighlights[0].id;
    }, 'reflow retains the translated highlight with its original ID');
    await page.locator('.undo-button').click();
    await page.locator('#block-2 .translation-text.done').waitFor();
    assert.doesNotMatch(await translatedHighlight.innerText(), /review needed/);
    await waitFor(() => readPaper().blocks.length === document.blocks.length && !readPaper().blocks[1].translationHighlights?.[0]?.needsReview, 'undo restores the translated anchor');

    await page.locator('#block-2').getByRole('button', { name: 'Paragraph actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Edit or Split...', exact: true }).click();
    await page.getByLabel('Paragraph source').fill('The passage was rewritten to describe a different research mechanism.');
    await page.getByRole('dialog', { name: 'Repair Paragraph 2', exact: true }).getByRole('button', { name: 'Save', exact: true }).click();
    await sourceHighlight.getByText(/source changed, review needed/).waitFor();
    await translatedHighlight.getByText(/source changed, review needed/).waitFor();
    await waitFor(() => readPaper().blocks[1].highlights?.[0]?.id === beforeEdit.highlights[0].id && readPaper().blocks[1].highlights[0].needsReview, 'edit retains the original highlight with its original ID');

    fs.writeFileSync(path.join(artifacts, 'reader-review-exports.json'), JSON.stringify(exports, null, 2));
    await page.screenshot({ path: path.join(artifacts, 'reader-review.png') });

    const button = name => page.getByRole('button', { name, exact: true });
    const range = async () => {
      await button('More ···').click();
      await button('Translation Range').click();
    };
    const prioritize = () => page.getByRole('button', { name: /^Prioritize current section in queue/ });
    const queueProgress = () => page.locator('.task-progress');
    const savedQueue = () => JSON.parse(fs.readFileSync(queuePath, 'utf8')).blocks;
    const scrollToResultsAndOpen = async () => {
      await button('More ···').click();
      await page.evaluate(() => {
        const host = document.querySelector('.main-scroll');
        const block = document.querySelector('#block-5');
        host.scrollTop += block.getBoundingClientRect().top - host.getBoundingClientRect().top + 2;
        host.dispatchEvent(new Event('scroll'));
        window.firstQueueSection = '';
        const observer = new MutationObserver(() => {
          const current = [...document.querySelectorAll('.modal button')].find(button => button.textContent.startsWith('Current section:'));
          if (current) { window.firstQueueSection = current.textContent; observer.disconnect(); }
        });
        observer.observe(document.querySelector('.modal'), { childList: true, subtree: true });
        [...document.querySelectorAll('.modal button')].find(button => button.textContent.trim() === 'Translation Range').click();
      });
      await page.waitForFunction(() => window.firstQueueSection);
      assert.match(await page.evaluate(() => window.firstQueueSection), /^Current section: Results/);
    };

    await page.locator('.library-row').filter({ hasText: 'Translation queue fixture' }).click();
    await page.getByRole('heading', { name: 'Translation queue fixture', exact: true }).waitFor();
    queuePhase = 'limited';
    await range();
    await page.getByRole('button', { name: /^Choose section: Abstract/ }).click();
    await waitFor(() => queueRequests[0]?.id === 2, 'the active abstract-only request');
    await scrollToResultsAndOpen();
    assert.equal(await prioritize().isDisabled(), true);
    assert.match(await prioritize().innerText(), /No queued blocks/);
    await button('Close dialog').click();
    await button('Stop').click();
    await waitFor(() => queueRequests[0].aborted, 'the first Ollama request to abort');
    assert.equal(savedQueue()[1].status, 'pending');

    queuePhase = 'priority';
    await button('Resume Translation').click();
    await waitFor(() => queueRequests[1]?.id === 2, 'the first request in the full pass');
    await queueProgress().getByText('0 of 5 processed', { exact: true }).waitFor();
    assert.match(await queueProgress().innerText(), /0 of 5 processed/);
    assert.doesNotMatch(await queueProgress().innerText(), /failed/, 'historical failures are outside the current pass');
    await scrollToResultsAndOpen();
    assert.match(await prioritize().innerText(), /2 queued blocks/);
    await prioritize().click();
    await page.getByText('Results will be translated after the current block. 2 queued blocks.').waitFor();
    queueRequests[1].release();
    await waitFor(() => queueRequests[3]?.id === 6, 'prioritized Results to run after the held block');
    assert.deepEqual(queueRequests.map(item => item.id), [2, 2, 5, 6]);
    await queueProgress().getByText('2 of 5 processed · 1 failed', { exact: true }).waitFor();
    assert.match(await queueProgress().innerText(), /2 of 5 processed · 1 failed/);
    await range();
    assert.equal(await prioritize().isDisabled(), true, 'the in-flight block and an earlier failure are outside the remaining queue');
    await button('Close dialog').click();

    // Block 2 has finished, block 6 is in flight and block 8 is still queued.
    // The lookup has its own cancellation and cache, even with the same Ollama model.
    const inspector = page.locator('.inspector');
    if (await button('Show Research Inspector').isVisible()) await button('Show Research Inspector').click();
    const explain = inspector.getByRole('button', { name: 'Explain', exact: true });
    const translate = inspector.getByRole('button', { name: 'Translate', exact: true });
    await selectText(page, '#block-8 .source-text', 'Queue closing paragraph');
    await explain.click({ timeout: 5000 });
    await waitFor(() => closingLookups[0], 'lookup during a held translation');
    await inspector.getByRole('button', { name: 'Cancel lookup', exact: true }).click({ timeout: 5000 });
    await waitFor(() => closingLookups[0].aborted, 'cancel lookup only');
    assert.ok(!queueRequests[3].aborted);
    await queueProgress().getByText('2 of 5 processed · 1 failed', { exact: true }).waitFor();

    await explain.click();
    await waitFor(() => closingLookups[1], 'retry the cancelled lookup');
    await selectText(page, '#block-2 .source-text', 'Queue opening paragraph');
    await waitFor(() => closingLookups[1].aborted, 'changing the selection aborts its old lookup');
    await translate.click();
    await inspector.getByText('开篇段落', { exact: true }).waitFor({ timeout: 5000 });
    const beforeCachedLookup = requests.length;
    await translate.click();
    await inspector.getByText('Using cached quick lookup.', { exact: true }).waitFor({ timeout: 5000 });
    assert.equal(requests.length, beforeCachedLookup);
    assert.equal(await inspector.locator('.inspector-result.explain').count(), 0);
    assert.ok(!queueRequests[3].aborted);

    await page.getByRole('button', { name: /Close inspector drawer|Hide inspector/ }).click();
    await selectText(page, '#block-8 .source-text', 'Queue closing paragraph', '.quick-selection-head strong');
    const quick = page.getByRole('dialog', { name: 'Quick selection' });
    assert.equal(await quick.getByRole('button', { name: 'Translate', exact: true }).getAttribute('title'),
      'Translate only the selected text into Simplified Chinese');
    assert.equal(await quick.getByRole('button', { name: 'Explain', exact: true }).getAttribute('title'),
      'Explain the selection in ' + await quick.locator('.lookup-language').inputValue());
    await quick.getByRole('button', { name: 'Move lookup to the top' }).click();
    assert.ok((await quick.boundingBox()).y < 24);
    await quick.getByRole('button', { name: 'Move lookup to the bottom' }).click();
    assert.ok((await quick.boundingBox()).y > 24);
    const quickExplain = quick.getByRole('button', { name: 'Explain', exact: true });
    await quickExplain.click({ timeout: 5000 });
    await waitFor(() => closingLookups[2], 'lookup from the floating selection panel');
    const color = quick.getByRole('button', { name: 'Cobalt highlight', exact: true });
    await color.click({ timeout: 5000 });
    assert.equal(await color.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => window.getSelection().toString()), 'Queue closing paragraph',
      'Rendering a local highlight must preserve the selected text while lookup is pending');
    await quick.getByRole('button', { name: 'Remove Highlight', exact: true }).click({ timeout: 5000 });
    assert.equal(await color.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.evaluate(() => window.getSelection().toString()), 'Queue closing paragraph',
      'Removing a local highlight must preserve the selected text while lookup is pending');
    assert.ok(!closingLookups[2].aborted && !queueRequests[3].aborted, 'Highlight changes must not cancel either task');
    await quick.getByRole('button', { name: 'Cancel lookup', exact: true }).click({ timeout: 5000 });
    await waitFor(() => closingLookups[2].aborted, 'cancel floating lookup only');
    assert.ok(!queueRequests[3].aborted);
    await quickExplain.click();
    await waitFor(() => closingLookups[3], 'retry lookup before stopping the translation');
    await button('Stop').click();
    await page.getByText('Translation stopped. Completed blocks are kept.', { exact: true }).waitFor();
    await waitFor(() => queueRequests[3].aborted && savedQueue()[1].status === 'ok' && savedQueue()[4].status === 'failed', 'the completed and failed block states to persist');
    assert.ok(!closingLookups[3].aborted, 'Stop should leave a concurrent selection lookup running');
    closingLookups[3].release();
    await quick.getByText('Explanation of the closing paragraph.', { exact: true }).waitFor({ timeout: 5000 });
    assert.deepEqual(queueRequests.map(item => item.id), [2, 2, 5, 6]);
    assert.equal(savedQueue()[5].status, 'pending');
    await page.keyboard.press('Control+Shift+n');
    await waitFor(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Note for selected passage'), 'focus selection note');
    const editNote = inspector.getByRole('button', { name: 'Edit selection note', exact: true });
    assert.equal(await editNote.getAttribute('aria-keyshortcuts'), 'Control+Shift+N');
    await editNote.click({ timeout: 5000 });
    assert.equal(await inspector.locator('textarea').evaluate(editor => {
      const box = editor.getBoundingClientRect();
      const panel = editor.closest('.inspector').getBoundingClientRect();
      return document.activeElement === editor && box.bottom > panel.top && box.top < panel.bottom;
    }), true, 'The inspector header focuses the current note and scrolls it into view');
    await page.keyboard.press('Control+Shift+i');
    await inspector.waitFor({ state: 'hidden', timeout: 5000 });
    await page.waitForTimeout(185);
    await page.keyboard.press('Control+Shift+i');
    await inspector.waitFor({ state: 'visible', timeout: 5000 });

    await app.close();
    app = null;
    app = await launch();
    page = await app.firstWindow();
    await page.getByRole('heading', { name: 'Translation queue fixture', exact: true }).waitFor();
    queuePhase = 'resume';
    await button('Resume Translation').click();
    await page.getByText('Translation pass finished. 1 block failed in this range and can be retried.', { exact: true }).waitFor();
    assert.deepEqual(queueRequests.map(item => item.id), [2, 2, 5, 6, 4, 5, 6, 8]);
    await waitFor(() => savedQueue()[7].status === 'failed' && savedQueue()[5].status === 'ok', 'the resumed pass to save');
    assert.equal(savedQueue()[1].translation, '段落 2 的译文。');
    console.log('Reader regression checks passed for navigation, selection lookup, terminology, exports, annotation undo, chapter priority, cancellation, and restart resume.');
  } catch (error) {
    await page?.screenshot({ path: path.join(artifacts, 'reader-review-failure.png') }).catch(() => {});
    throw error;
  } finally {
    heldA?.release();
    for (const lookup of closingLookups) lookup.release();
    fs.writeFileSync(path.join(artifacts, 'reader-review-requests.json'), JSON.stringify(requests, null, 2));
    await app?.close();
    ollama.closeAllConnections();
    await new Promise(resolve => ollama.close(resolve));
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
