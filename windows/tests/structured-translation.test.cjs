const { test } = require('node:test');
const assert = require('node:assert/strict');

const modules = Promise.all([import('../src/structuredTranslation.mjs'), import('../src/academicMarkdown.mjs'),
  import('../src/exportDocuments.mjs'), import('../src/outputCache.mjs')]);
const config = { sourceLanguage: 'English', targetLanguage: 'French', aiProvider: 'ollama', translationModel: 'local',
  maxParagraphChars: 300, ollamaBaseURL: 'http://127.0.0.1:11434' };
const token = n => '__PAPERBRIDGE_TOKEN_' + n + '__';
const boundary = n => '__PAPERBRIDGE_BREAK_' + n + '__';

async function paperFor(source) {
  const [, { parsedMarkdownBlocks }] = await modules;
  return { name: 'Study', sourceMode: 'mineru', blocks: parsedMarkdownBlocks(source), taskSettings: config };
}

async function translate(input, request, overrides = {}) {
  const [{ runStructuredTranslation }] = await modules;
  let paper = input;
  const status = await runStructuredTranslation({
    paper, config, prepare: () => true, request, check() {}, save: draft => { paper = { ...paper, ...draft }; },
    progress() {}, translateSpans: () => assert.fail('unexpected fallback'), ...overrides
  });
  return { status, paper };
}

test('paragraphs share context across figures, code and references but tokens cannot cross paragraph boundaries', async () => {
  const [{ structuredTranslationPlan, restoreStructuredBatch }] = await modules;
  const paper = await paperFor('First $x$.\n\n![Figure](image.png)\n\n~~~js\nconst v = 1\n~~~\n\nSecond $y$.\n\n## References\n\n[1] A reference.');
  const batches = structuredTranslationPlan(paper.blocks);
  assert.equal(batches.length, 1);
  const [batch] = batches;
  const first = 'Un ' + token(0) + '.', second = 'Deux ' + token(1) + '.';
  assert.equal(batch.source, 'First ' + token(0) + '.\n\n' + boundary(1) + '\n\nSecond ' + token(1) + '.');
  for (const separator of ['\n\n' + boundary(1) + '\n\n', '\r\n \r\n\r\n']) {
    assert.deepEqual(restoreStructuredBatch(batch, first + separator + second), ['Un $x$.', 'Deux $y$.']);
  }
  for (const invalid of [first, first + boundary(1), first + boundary(2) + second, first + boundary(1).toLowerCase() + '\n\n' + second,
    first + boundary(1) + boundary(1) + second, second + '\n\n' + first, first + token(0) + '\n\n' + second,
    first + '\n\n' + second + '\n\nExtra', first + '\n\n' + second + ' $z$', first + '\n\n' + second + ' [new link](example.com)']) {
    assert.throws(() => restoreStructuredBatch(batch, invalid), { code: 'PROTECTED_MARKDOWN_CHANGED' });
  }
  const [three] = structuredTranslationPlan((await paperFor('First.\n\nSecond.\n\nThird.')).blocks);
  for (const invalid of ['Un' + boundary(2) + 'Deux' + boundary(1) + 'Trois', 'Un' + boundary(1) + 'Deux\n\nTrois']) {
    assert.throws(() => restoreStructuredBatch(three, invalid), { code: 'PROTECTED_MARKDOWN_CHANGED' });
  }
});

test('contextual Markdown restores prefixes, keeps original assets and exports separately from Reader', async () => {
  const [{ structuredBatchVersion }, , { markdownDocuments }, { switchOutputSettings }] = await modules;
  const source = ['## Study', 'An author line', '3. Read $x$.', '![Chart](images/plot.png)', '> Conclusion', '## References', '[1] Source.'].join('\n\n');
  const paper = await paperFor(source);
  paper.blocks[0] = { ...paper.blocks[0], status: 'ok', translationMarkdown: '## Reader title', translationLanguage: config };
  const original = structuredClone(paper);
  let calls = 0;
  const result = await translate(paper, text => {
    calls++;
    assert.doesNotMatch(text, /author line|Chart|images|References|Source|\$x\$/);
    return text.replace('## Study', '# Étude').replace('3. Read', '1) Lire').replace('> Conclusion', 'Résultats\nObservation');
  }, { verbatimIDs: new Set([2]) });
  const draft = result.paper;
  assert.equal(calls, 1);
  assert.deepEqual(paper, original);
  assert.deepEqual(draft.blocks, original.blocks);
  assert.equal(draft.connectedShared, false);
  assert.equal(draft.connectedBatchVersion, structuredBatchVersion);
  assert.equal(draft.connectedTranslation, ['## Étude', 'An author line', '3. Lire $x$.', '![Chart](images/plot.png)',
    '> Résultats\n> Observation', '## References', '[1] Source.'].join('\n\n'));
  const documents = markdownDocuments(draft);
  const full = documents.find(doc => doc.kind === 'full');
  assert.equal(full.content, draft.connectedTranslation);
  assert.equal(markdownDocuments(draft, undefined, 'full')[0].content, full.content);
  assert.match(full.filename, /fr/);
  assert.match(documents.find(doc => doc.kind === 'translated').content, /## Reader title/);
  assert.ok(documents.find(doc => doc.kind === 'analysis').content.includes(draft.connectedTranslation));
  const resize = { ...config, maxParagraphChars: 1300 };
  const resized = switchOutputSettings(draft, config, resize);
  assert.equal(resized.connectedTranslation, draft.connectedTranslation);
  const german = { ...resize, targetLanguage: 'German' };
  const swapped = switchOutputSettings(resized, resize, german);
  assert.equal(swapped.connectedTranslation, '');
  const restored = switchOutputSettings(JSON.parse(JSON.stringify(swapped)), german, config);
  assert.equal(restored.connectedTranslation, draft.connectedTranslation);
  assert.match((await translate(restored, assert.fail, { prepare: assert.fail })).status, /Using the saved/);
});

test('repairing list and quote markers preserves indented and fenced code byte for byte', async () => {
  const source = '- Explain this\n\n      # keep this\n      x()\n\n> Explain this\n> ```\n> # keep this\n> ```';
  const original = await paperFor(source);
  const { paper } = await translate(original, text => {
    assert.doesNotMatch(text, /keep this|x\(\)/);
    return text.replaceAll('Explain this', 'Explication').replace('- Explication', '1. Explication');
  });
  assert.equal(paper.connectedTranslation, source.replaceAll('Explain this', 'Explication'));
});

test('hard splits keep markers intact and never stitch a half-translated paragraph onto its source', async () => {
  const [{ structuredTranslationPlan }] = await modules;
  const input = 'A'.repeat(4795) + '$x$' + 'B'.repeat(100) + ' ' + boundary(1) + ' ' + token(0);
  const paper = await paperFor(input);
  const plan = structuredTranslationPlan(paper.blocks);
  assert.equal(plan.length, 2);
  assert.match(plan[1].source, /^__PAPERBRIDGE_TOKEN_0__/);
  let calls = 0;
  const partial = (await translate(paper, () => ++calls === 1 ? 'Début.' : 'Truncated.')).paper;
  assert.equal(calls, 2);
  assert.equal(partial.connectedTranslation, '> Translation unavailable. Original text follows.\n\n' + input);
  const resumed = await translate(JSON.parse(JSON.stringify(partial)), text => { calls++; return text; });
  assert.equal(calls, 3);
  assert.equal(resumed.paper.connectedTranslation, 'Début. ' + input.slice(4795));
});

test('legacy upgrade survives failures, switching models and restart without overwriting the saved text or rebilling successful passages', async () => {
  const [, { withSharedMarkdownTranslation }, { markdownDocuments }, { switchOutputSettings }] = await modules;
  const paper = await paperFor('Opening paragraph. '.repeat(232) + '\n\nSecond $a$. ' + 'Data. '.repeat(140));
  paper.blocks = paper.blocks.map(b => ({ ...b, status: 'ok', translationMarkdown: 'Reader ' + b.id, translationLanguage: config }));
  const legacy = withSharedMarkdownTranslation(paper);
  const paid = { ...config, aiProvider: 'openai', openAITranslationModel: 'test' };
  let calls = 0;
  const failed = await translate(legacy, text => {
    calls++;
    return text.startsWith('Opening') ? 'Premier.' : 'No marker';
  }, { config: paid });
  assert.equal(calls, 2);
  assert.match(failed.status, /previous full translation was kept/);
  assert.equal(failed.paper.connectedTranslation, legacy.connectedTranslation);
  assert.equal(failed.paper.connectedShared, true);
  assert.equal(markdownDocuments(failed.paper).find(doc => doc.kind === 'full').content, legacy.connectedTranslation);
  const swapped = switchOutputSettings(failed.paper, paid, config);
  assert.equal(swapped.connectedReplacement, undefined);
  const restored = switchOutputSettings(JSON.parse(JSON.stringify(swapped)), config, paid);
  const retry = await translate(restored, text => { calls++; return 'Deux ' + token(0); }, { config: paid });
  assert.equal(calls, 3);
  assert.equal(retry.paper.connectedTranslation, 'Premier.\n\nDeux $a$');
  assert.equal(retry.paper.connectedShared, false);
  assert.equal(retry.paper.connectedReplacement, undefined);
  assert.deepEqual(retry.paper.blocks.map(b => b.translationMarkdown), ['Reader 1', 'Reader 2']);
});

test('explicit local retry splits lost boundaries and protects markup, paid retry remains a single request', async () => {
  const paper = await paperFor('Read $x$.\n\nSecond.');
  let calls = 0;
  const lost = () => { calls++; return 'Lost markers.'; };
  const failed = (await translate(paper, lost)).paper;
  assert.equal(calls, 1);
  assert.match(failed.connectedTranslation, /Translation unavailable/);
  const local = await translate(failed, text => { calls++; return text === 'Second.' ? 'Deux.' : 'Missing.'; }, {
    translateSpans: span => span.text.replace('Read', 'Lire')
  });
  assert.equal(calls, 3);
  assert.equal(local.paper.connectedTranslation, 'Lire $x$.\n\nDeux.');
  const paid = await translate(failed, lost, { config: { ...config, aiProvider: 'openai' } });
  assert.equal(calls, 4);
  assert.equal(paid.paper.connectedBlocks[0].status, 'failed');
});

test('same-language generation, cancellation, setup failure and provider errors never issue unintended requests or overwrite prior work', async () => {
  const source = '## Results\n\nRead $x$.';
  const paper = await paperFor(source);
  const same = await translate(paper, assert.fail, { config: { ...config, targetLanguage: 'English' }, prepare: assert.fail });
  assert.equal(same.paper.connectedTranslation, source);
  assert.equal((await translate(paper, assert.fail, { prepare: () => false })).paper, paper);
  let cancelled = false;
  await assert.rejects(() => translate(paper, text => { cancelled = true; return text; }, {
    check: () => { if (cancelled) throw new Error('Cancelled'); }, save: assert.fail
  }), /Cancelled/);
  await assert.rejects(() => translate(paper, () => { throw new Error('rate or usage limit'); },
    { config: { ...config, aiProvider: 'openai' }, save: assert.fail }), /usage limit/);
});
