const test = require('node:test');
const assert = require('node:assert/strict');

test('numbered front-matter names remain associated with their published affiliations', async () => {
  const { findNumberedAuthorBlock } = await import('../src/authorByline.mjs');
  const { connectedRetryExcerpts } = await import('../src/connectedTranslation.mjs');
  const names = 'María López-García¹, J. B. Smith¹, ², and Miguel de Val-Borro²';
  const first = '1 Center for Astrophysics, 2 University Observatory';
  const paper = (...texts) => texts.map((text, index) => ({ id: index + 1, text }));
  const blocks = paper('Observations at High Resolution', names, first, 'Abstract', 'We report $N=3$ observations.');
  assert.equal(findNumberedAuthorBlock(blocks), blocks[1]);
  const languages = { sourceLanguage: 'English', targetLanguage: 'French' };
  const custom = [{ ...languages, source: 'Miguel de Val-Borro', target: 'Miguel de Val-Borro' }];
  assert.equal(findNumberedAuthorBlock(blocks, languages, custom), null);
  assert.equal(findNumberedAuthorBlock(blocks, { ...languages, targetLanguage: 'Japanese' }, custom), blocks[1]);
  assert.equal(findNumberedAuthorBlock(blocks, { translationStyleGuide: 'Transliterate the byline.' }), null);
  for (const lines of [
    ['Calibration', 'The authors compared sample A1, control B2.', first],
    ['Calibration', 'Abstract', names, first],
    ['Calibration', names, '1 A summary of the results.'],
    ['Calibration', names, '3 Center for Astrophysics'],
    ['Calibration', 'Trace those rays to the detector.', first]
  ]) assert.equal(findNumberedAuthorBlock(paper(...lines)), null);
  const original = blocks.map(block => block.text).join('\r\n\r\n');
  for (const retry of [false, true]) {
    const parts = connectedRetryExcerpts({ source: original }, retry, names);
    assert.deepEqual(parts.filter(part => part.preserve).map(part => part.source), [names]);
    assert.equal(parts.map(part => part.separator + part.source).join(''), original);
    assert.ok(parts.filter(part => !part.preserve).some(part => part.source.includes(first)));
  }
  const example = { source: 'A code sample:\n\n' + '\x60\x60\x60\n\n' + names + '\n\n\x60\x60\x60' };
  assert.deepEqual(connectedRetryExcerpts(example, false, names), [{ source: example.source, separator: '' }]);
});

test('new full-paper excerpts use complete characters and preserve scientific prose and markup', async () => {
  const { planConnectedBatches } = await import('../src/connectedTranslation.mjs');
  const plan = paragraphs => planConnectedBatches(paragraphs.map((text, i) => ({ id: i + 1, text }))).map(batch => batch.source);
  for (const character of ['e\u0301', '👩‍🔬', '𠮷']) {
    const first = 'a'.repeat(4799) + character;
    assert.deepEqual(plan([first + 'b'.repeat(40)]), [first, 'b'.repeat(40)]);
  }
  const paragraphs = ['𠮷'.repeat(1600), 'é'.normalize('NFD').repeat(1500)];
  assert.deepEqual(plan(paragraphs), [paragraphs.join('\n\n')]);
  const opening = 'The reference sensor recorded two independent estimates.';
  const sentence = 'The sensor calibration was repeated '.repeat(131) + 'in  both\ttrials.';
  assert.deepEqual(plan([opening + ' ' + sentence]), [opening + ' ' + sentence]); // still below the limit
  const extended = [opening, opening, opening, sentence].join(' ');
  const parts = plan([extended]);
  assert.ok(parts.at(-1).endsWith(sentence), 'A complete sentence that fits a fresh batch stays together');
  const formula = '$$' + 'x+1'.repeat(2200) + '$$';
  const withMarkup = 'a'.repeat(4794) + formula + 'bc'.repeat(100);
  const preserved = plan([withMarkup]);
  assert.equal(preserved.join(''), withMarkup);
  assert.equal(preserved.filter(piece => piece.includes(formula)).length, 1);
});

test('connected translation groups adjacent paragraphs and leaves resources and references in order', async () => {
  const { planConnectedBatches } = await import('../src/connectedTranslation.mjs');
  const blocks = [
    { id: 1, text: 'Opening paragraph.' },
    { id: 2, text: 'Second paragraph.' },
    { id: 3, sourceMarkdown: '$$x=2$$', resource: true },
    { id: 4, text: 'Results go here.' },
    { id: 5, text: 'References', heading: true },
    { id: 6, text: '[1] Leave this citation entry alone.' },
    { id: 7, text: 'Appendix', heading: true },
    { id: 8, text: 'Supplemental text.' }
  ];
  assert.deepEqual(planConnectedBatches(blocks), [
    { kind: 'translation', source: 'Opening paragraph.\n\nSecond paragraph.' },
    { kind: 'original', source: '$$x=2$$' },
    { kind: 'translation', source: 'Results go here.' },
    { kind: 'original', source: 'References' },
    { kind: 'original', source: '[1] Leave this citation entry alone.' },
    { kind: 'translation', source: 'Appendix\n\nSupplemental text.' }
  ]);
});

test('current drafts keep long web addresses intact and restore their exact raw source', async () => {
  const { planConnectedBatches, supportsConnectedBatchVersion } = await import('../src/connectedTranslation.mjs');
  const address = 'www.example.org/archive_(study)/' + 'measurements/'.repeat(440) + 'data';
  const text = 'Before the trial. ' + address + ' Follow the protocol.';
  const blocks = [{ id: 1, text }];
  assert.deepEqual(planConnectedBatches(blocks), [{ kind: 'translation', source: text }]);
  for (const version of [1, 2]) {
    assert.equal(supportsConnectedBatchVersion(version), true);
    const legacy = planConnectedBatches(blocks, version);
    assert.ok(legacy.length > 1);
    assert.equal(legacy.some(batch => batch.source.includes(address)), false);
  }
});

test('an explicit local retry divides a long batch after generation repeats or reaches its output limit', async () => {
  const { connectedRetryExcerpts, localConnectedRetry } = await import('../src/connectedTranslation.mjs');
  const author = 'Ana Díaz · Research Observatory';
  const formula = '$$ R(t) = f(t)\n\n + c $$';
  const source = '🔬 Observe the sample at 532 nm. '.repeat(65) + formula + '\r\n \r\n' + author +
    '\n\n' + 'The readings remained stable. '.repeat(66).trimEnd();
  const batch = { source };
  for (const error of ["Error invoking remote method 'ollama:generate': Error: Ollama 500: prediction aborted, token repeat limit reached",
    'Model response was cut off. Try a smaller paragraph.']) {
    const saved = { source, status: 'failed', error };
    const mode = localConnectedRetry(batch, saved, 'ollama');
    assert.equal(mode, 'short');
    const pieces = connectedRetryExcerpts(batch, mode, author);
    assert.ok(pieces.length > 3);
    assert.ok(pieces.every(piece => [...piece.source].length < 1100));
    assert.equal(pieces.map(piece => piece.separator + piece.source).join(''), source);
    assert.equal(pieces.find(piece => piece.preserve && piece.source === author)?.source, author);
    assert.equal(pieces.filter(piece => piece.source.includes(formula)).length, 1);
    assert.equal(localConnectedRetry(batch, saved, 'openai'), null);
    assert.equal(localConnectedRetry({ source: 'Edited.' }, saved, 'ollama'), null);
  }
  assert.equal(localConnectedRetry(batch, { source, status: 'ok', retryShortExcerpts: true }, 'ollama'), null);
  assert.equal(localConnectedRetry(batch, { source, status: 'failed', error: 'Connection lost' }, 'ollama'), null);
});

test('explicit local formula retries preserve paragraph separators and whole protected Markdown', async () => {
  const { connectedRetryExcerpts, localConnectedRetry, restoreConnectedExcerpt } = await import('../src/connectedTranslation.mjs');
  const { protectMarkdown } = await import('../src/prompts.mjs');
  const formula = '$$N = 6\n\nx = 9$$';
  const source = 'Intro '.repeat(170) + formula + '\r\n \r\n' + 'Next '.repeat(160) + '`sample`\n\nEnd.';
  const batch = { kind: 'translation', source };
  const failed = { ...batch, errorCode: 'PROTECTED_MARKDOWN_CHANGED', status: 'failed' };
  const pieces = connectedRetryExcerpts(batch, localConnectedRetry(batch, failed, 'ollama'));
  assert.equal(pieces.length, 3);
  assert.equal(pieces.map(part => part.separator + part.source).join(''), source);
  assert.ok(pieces[0].source.endsWith(formula));
  assert.equal(pieces[1].separator, '\r\n \r\n');
  const legacy = { ...batch, status: 'failed', error: 'The model changed a protected formula, figure, or link. Retry this batch.' };
  assert.equal(localConnectedRetry(batch, legacy, 'ollama'), 'markup');
  for (const [saved, provider] of [[undefined, 'ollama'], [failed, 'openai'], [{ ...failed, source: 'Old' }, 'ollama'],
    [{ ...failed, status: 'ok' }, 'ollama'], [{ ...failed, errorCode: 'NETWORK' }, 'ollama']]) {
    assert.equal(localConnectedRetry(batch, saved, provider), null);
  }
  const protectedFormula = protectMarkdown(formula);
  assert.throws(() => restoreConnectedExcerpt('Lost formula.', protectedFormula.tokens), { code: 'PROTECTED_MARKDOWN_CHANGED' });
});

test('last-resort local translation takes protected bytes and split technical words from the source', async () => {
  const { protectMarkdown } = await import('../src/prompts.mjs');
  const { translateAroundMarkup } = await import('../src/connectedTranslation.mjs');
  const source = 'Learn pre-so<u>ftmax</u> with $x_1$.\r\n\r\nCompare `$&` and $$y = 2$$.';
  const seen = [];
  const translated = await translateAroundMarkup(protectMarkdown(source), async text => {
    seen.push(text);
    return { Learn: '学习', with: '使用', Compare: '比较', and: '与' }[text];
  });
  assert.deepEqual(seen, ['Learn', 'with', 'Compare', 'and']);
  assert.equal(translated, '学习 pre-so<u>ftmax</u> 使用 $x_1$.\r\n\r\n比较 `$&` 与 $$y = 2$$.');
  const { restoreConnectedExcerpt } = await import('../src/connectedTranslation.mjs');
  const heading = '## 3.4 Embeddings and Softmax';
  assert.throws(() => restoreConnectedExcerpt('An unrequested explanation of softmax. '.repeat(4), [], heading),
    { code: 'PROTECTED_MARKDOWN_CHANGED' });
  assert.throws(() => restoreConnectedExcerpt('## 嵌入\n\n```\nP(i) = exp(x_i)\n```', []),
    { code: 'PROTECTED_MARKDOWN_CHANGED' });
  for (const injected of ['Visit www.example.org/data', 'Write to authors@example.org']) {
    assert.throws(() => restoreConnectedExcerpt(injected, [], heading), { code: 'PROTECTED_MARKDOWN_CHANGED' });
  }
  assert.equal(await translateAroundMarkup(protectMarkdown(heading), async title => {
    assert.equal(title, '3.4 Embeddings and Softmax');
    return '3.4 嵌入与 Softmax';
  }), '## 3.4 嵌入与 Softmax');
  for (const answer of ['', '__PAPERBRIDGE_TOKEN_1__', '<img src=x>']) {
    await assert.rejects(translateAroundMarkup(protectMarkdown('Compare $x$.'), async () => answer), /could not translate/);
  }
});

test('long excerpts preserve punctuation, Unicode, and whole protected figures at a batch boundary', async () => {
  const { planConnectedBatches, restoreConnectedExcerpt } = await import('../src/connectedTranslation.mjs');
  const { protectMarkdown } = await import('../src/prompts.mjs');
  const { countCharacters } = await import('../src/sectionHeadings.mjs');
  const image = `data:image/png;base64,${'A'.repeat(7000)}`;
  const source = `${'a'.repeat(4799)}😀${'b'.repeat(4788)}${image}?! \$x=2\$ tail.`;
  const batches = planConnectedBatches([{ id: 1, text: source }]);
  assert.ok(batches.length > 2);
  assert.equal(batches.map(batch => batch.source).join('').replace(/\s/g, ''), source.replace(/\s/g, ''));
  assert.equal(batches.filter(batch => batch.source.includes(image)).length, 1);
  for (const batch of batches) {
    assert.doesNotMatch(batch.source, /^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/);
    assert.ok(countCharacters(protectMarkdown(batch.source).text) <= 4800);
  }
  const protectedBlock = protectMarkdown(`Equation $x=2$ and ${image}`);
  const [first, second] = protectedBlock.tokens.map(([marker]) => marker);
  assert.equal(restoreConnectedExcerpt(protectedBlock.text, protectedBlock.tokens), `Equation $x=2$ and ${image}`);
  for (const output of [first, `${first} ${second} ${second}`, `${second} ${first}`]) {
    assert.throws(() => restoreConnectedExcerpt(output, protectedBlock.tokens), /Retry this batch/);
  }
});

test('version 1 Unicode drafts retain the original batch numbering and failure metadata on export', async () => {
  const { planConnectedBatches, pendingConnectedBatches } = await import('../src/connectedTranslation.mjs');
  const { connectedTranslationMarkdown } = await import('../src/connectedTranslationExport.mjs');
  const blocks = [{ id: 1, text: 'a'.repeat(4799) + 'e\u0301' + 'b'.repeat(40) }];
  const saved = planConnectedBatches(blocks, 1);
  assert.equal(saved[0].source.at(-1), 'e');
  assert.equal(saved[1].source[0], '\u0301');
  assert.notDeepEqual(saved, planConnectedBatches(blocks));
  const first = { ...saved[0], status: 'ok', output: 'A previously translated excerpt.' };
  const second = { ...saved[1], status: 'failed', output: saved[1].source, error: 'Interrupted' };
  const paper = { blocks, connectedBatchVersion: 1, connectedBlocks: [first, second],
    connectedTranslation: first.output + '\n\n' + second.output };
  assert.deepEqual(pendingConnectedBatches(paper), [second]);
  const md = connectedTranslationMarkdown(paper);
  assert.match(md, /Connected translation failed for batch 2/);
  assert.ok(md.includes(first.output) && md.endsWith(second.source));
});

test('connected batch status survives model switches and excludes stale or legacy drafts from resume', async () => {
  const { pendingConnectedBatches, connectedBatchVersion } = await import('../src/connectedTranslation.mjs');
  const { switchOutputSettings } = await import('../src/outputCache.mjs');
  const settings = { aiProvider: 'ollama', translationModel: 'model:a', sourceLanguage: 'English', targetLanguage: 'French' };
  const next = { ...settings, translationModel: 'model:b' };
  const failed = { kind: 'translation', source: 'Second excerpt.', output: 'Second excerpt.', status: 'failed' };
  const paper = {
    blocks: [{ id: 1, text: 'First excerpt.' }, { id: 2, text: 'Second excerpt.' }],
    connectedTranslation: 'Premier extrait.\n\nSecond excerpt.',
    connectedBatchVersion,
    connectedBlocks: [
      { kind: 'translation', source: 'First excerpt.', output: 'Premier extrait.', status: 'ok' },
      failed
    ]
  };
  const switched = switchOutputSettings(paper, settings, next);
  assert.deepEqual(pendingConnectedBatches(switched), []);
  const restored = switchOutputSettings(switched, next, settings);
  assert.equal(restored.connectedTranslation, paper.connectedTranslation);
  assert.deepEqual(pendingConnectedBatches(restored), [{ ...failed, translationLanguage: null }]);
  assert.equal(Object.hasOwn(failed, 'translationLanguage'), false, 'migration must leave the original legacy fixture untouched');
  assert.deepEqual(pendingConnectedBatches({ ...restored, connectedStale: true }), []);
  assert.deepEqual(pendingConnectedBatches({ ...restored, connectedBatchVersion: null }), []);
});

test('inline failure notices are scoped to exact saved batch positions, even for duplicate originals', async () => {
  const { connectedDraftMarkers, connectedBatchVersion } = await import('../src/connectedTranslation.mjs');
  const passage = '🧪 Identical title.';
  const batch = { kind: 'translation', source: passage, output: passage };
  const paper = { connectedBatchVersion, connectedTranslation: passage + '\n\n' + passage,
    connectedBlocks: [{ ...batch, status: 'ok' }, { ...batch, status: 'failed' }] };
  assert.deepEqual(connectedDraftMarkers(paper), [
    { number: 2, status: 'failed', offset: passage.length + 2, end: paper.connectedTranslation.length }
  ]);
  for (const changed of [
    { connectedStale: true }, { connectedTranslation: passage }, { connectedTranslation: passage + '  ' + passage },
    { connectedBlocks: [paper.connectedBlocks[0], { ...paper.connectedBlocks[1], source: 'Different original' }] }
  ]) assert.deepEqual(connectedDraftMarkers({ ...paper, ...changed }), []);
});
