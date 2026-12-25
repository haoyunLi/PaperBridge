const test = require('node:test');
const assert = require('node:assert/strict');

test('a single missing local marker can be retried without exposing content or accepting a reordered result', async () => {
  const { markdownTranslationPrompt, missingMarkerRetry, restoreMarkdown } = await import('../src/prompts.mjs');
  const tokens = [['__PAPERBRIDGE_TOKEN_7__', '$F=ma$'], ['__PAPERBRIDGE_TOKEN_8__', '$C_{50}$'],
    ['__PAPERBRIDGE_TOKEN_10__', '![Panel A](images/experiment.png)']];
  const [a, b, c] = tokens.map(([marker]) => marker);
  const source = 'Compare ' + a + ' and ' + b + ' in ' + c;
  const prompt = markdownTranslationPrompt(source, 'English', 'Simplified Chinese');
  const dropped = '比较 ' + a + ' 和 ' + c;
  const retry = missingMarkerRetry('ollama', prompt, '', tokens, dropped);
  assert.ok(retry.prompt.endsWith('Compare __P7__ and __P8__ in __P10__'));
  assert.doesNotMatch(retry.prompt, /PAPERBRIDGE_TOKEN|F=ma|C_\{50\}|experiment\.png/);
  const expanded = retry.expand('比较 __P7__ 和 __P8__，见 __P10__');
  assert.equal(restoreMarkdown(expanded, tokens), '比较 $F=ma$ 和 $C_{50}$，见 ![Panel A](images/experiment.png)');
  for (const bad of ['__P7__ __P8__', '__P7__ __P10__ __P8__', '__P7__ __P8__ __P8__ __P10__',
    '__P7__ __P0__ __P10__', '__P7__ __P8__ __P10__ ' + a]) {
    assert.throws(() => retry.expand(bad), { code: 'PROTECTED_MARKDOWN_CHANGED' });
  }
  for (const answer of [source, 'omitted everything', a + a, c + b, a + c + c, a + '__PAPERBRIDGE_TOKEN_1__']) {
    assert.equal(missingMarkerRetry('ollama', prompt, '', tokens, answer), null);
  }
  assert.equal(missingMarkerRetry('openai', prompt, '', tokens, dropped), null);
  assert.equal(missingMarkerRetry('ollama', prompt + ' __P7__', '', tokens, dropped), null);
  assert.equal(missingMarkerRetry('ollama', prompt, 'Preserve __P10__', tokens, dropped), null);
  assert.equal(missingMarkerRetry('ollama', prompt, '', [tokens[0]], '无公式'), null);
});

test('a highlighted Python import is preserved only when it introduces a Python listing', async () => {
  const { pythonImportBeforeListing } = await import('../src/academicMarkdown.mjs');
  const listing = { resource: true, sourceMarkdown: '~~~python\nprint(Reader)\n~~~' };
  const check = (sourceMarkdown, next = listing) => pythonImportBeforeListing({ sourceMarkdown }, next);
  assert.ok(check('**from** tabbed.reading **import** Reader'));
  assert.ok(check('__import__ package.io __as__ io, sys'));
  assert.ok(check('**from** . import *'));
  assert.equal(check('**from** the paper **import** new results'), false);
  assert.equal(check('**from** tabbed **import** io.Reader'), false);
  assert.equal(check('**from** tabbed **import** Reader', { ...listing, sourceMarkdown: '~~~text\nReader\n~~~' }), false);
  assert.equal(check('**from** tabbed **import** Reader', null), false);
  assert.equal(check('from tabbed import Reader'), false);
});

test('Markdown translation tokens preserve formulas and figure references', async () => {
  const { protectMarkdown, restoreMarkdown } = await import('../src/prompts.mjs');
  const original = 'The formula $E=mc^2$ appears beside ![plot](data:image/png;base64,AAAA).';
  const protectedBlock = protectMarkdown(original);
  assert.ok(!protectedBlock.text.includes('AAAA'));
  assert.equal(restoreMarkdown(protectedBlock.text, protectedBlock.tokens), original);
  assert.throws(() => restoreMarkdown('A model dropped every token.', protectedBlock.tokens));
});

test('structured paragraphs mask complete code spans and nested figures before translation', async () => {
  const { protectStructuredMarkdown } = await import('../src/academicMarkdown.mjs');
  const { restoreMarkdown } = await import('../src/prompts.mjs');
  const code = '``printf(`sample`, "β")``';
  const image = '![reference](figures/panel(2).png "run 2")';
  const tagged = '<span title="Δ > 0">';
  const source = 'Use [' + code + ' on the ' + image + '](notes/method(2).md), then compare ' + tagged + 'the result</span>.';
  const { text, tokens } = protectStructuredMarkdown(source);
  for (const literal of [code, image, tagged, '](notes/method(2).md)']) assert.ok(tokens.some(([, value]) => value === literal), literal);
  for (const word of ['printf', 'sample', 'figures/', 'run 2', 'notes/', 'Δ']) assert.equal(text.includes(word), false, word);
  const translated = text.replace('Use ', '使用').replace(' on the ', '，见').replace('then compare', '再比较').replace('the result', '结果');
  const rendered = restoreMarkdown(translated, tokens);
  assert.ok(rendered.includes('[' + code + '，见' + image + '](notes/method(2).md)'));
  assert.ok(rendered.includes(tagged + '结果</span>'));
  const fence = ['````python', 'print("```")', 'x = "second line"', '````'].join('\n');
  const mixed = protectStructuredMarkdown('The example follows.\n\n' + fence + '\n\nCompare the readings.');
  assert.ok(mixed.tokens.some(([, value]) => value === fence));
  assert.ok(mixed.text.endsWith('Compare the readings.'));
  assert.equal(mixed.text.includes('second line'), false);
});

test('visible web and email addresses stay whole while their surrounding prose can be translated', async () => {
  const { protectStructuredMarkdown } = await import('../src/academicMarkdown.mjs');
  const { restoreMarkdown } = await import('../src/prompts.mjs');
  const urls = ['https://example.org/a/(phase)/calibration#plot', 'www.example.org/archive_(notes)/data', 'authors+study@example.org'];
  const source = `See (${urls[0]}), then ${urls[1]}. Contact ${urls[2]}.`;
  const { text, tokens } = protectStructuredMarkdown(source);
  assert.equal(text, 'See (__PAPERBRIDGE_TOKEN_0__), then __PAPERBRIDGE_TOKEN_1__. Contact __PAPERBRIDGE_TOKEN_2__.');
  const { parseMarkdown } = await import('../src/markdownRendering.mjs');
  const translated = '参见__PAPERBRIDGE_TOKEN_0__。其次是__PAPERBRIDGE_TOKEN_1__，联系__PAPERBRIDGE_TOKEN_2__。';
  const links = value => parseMarkdown(value).children[0].children.filter(node => node.type === 'link')
    .map(node => [node.url, node.children.map(child => child.value).join('')]);
  assert.deepEqual(links(restoreMarkdown(translated, tokens)), links(source));
  for (const address of ['https://example.org/a>file', 'www.example.org/a_(b)?x=1&amp;y=2', 'www.example.org/path*a*c', 'a+b@example.org']) {
    const original = 'See ' + address + ' for data.';
    const item = protectStructuredMarkdown(original);
    assert.deepEqual(links(restoreMarkdown('见' + item.tokens[0][0] + '。', item.tokens)), links(original));
  }
  const plain = protectStructuredMarkdown(source, { boundLinks: false });
  assert.equal(restoreMarkdown(plain.text, plain.tokens), source);
  const visibleAddress = '[www.example.org/readings_(v2)](https://example.org/redirect?n=1)';
  const explicit = protectStructuredMarkdown('See ' + visibleAddress + ' for measurements.');
  assert.deepEqual(explicit.tokens.map(([, value]) => value), [visibleAddress]);
  const angle = '<https://example.org/measurements_(v2)>';
  assert.deepEqual(protectStructuredMarkdown('See ' + angle + '!').tokens.map(([, value]) => value), [angle]);
});

test('structured translation keeps clickable link destinations when the model localizes punctuation', async () => {
  const { protectStructuredMarkdown } = await import('../src/academicMarkdown.mjs');
  const { restoreMarkdown } = await import('../src/prompts.mjs');
  const { parseMarkdown } = await import('../src/markdownRendering.mjs');
  const source = '(see [documentation](https://mscaudill.github.io/tabbed/)) and [**notes**](docs/a_(2).md "Notes").';
  const { text, tokens } = protectStructuredMarkdown(source);
  const localized = text.replace('documentation', '文档').replace('notes', '说明')
    .replaceAll('(', '（').replaceAll(')', '）');
  const result = restoreMarkdown(localized, tokens);
  const links = parseMarkdown(result).children[0].children.filter(node => node.type === 'link');
  assert.deepEqual(links.map(({ url, title }) => [url, title]), [
    ['https://mscaudill.github.io/tabbed/', null], ['docs/a_(2).md', 'Notes']
  ]);
  assert.ok(result.startsWith('（see [文档](https://mscaudill.github.io/tabbed/)）'));
  assert.ok(result.endsWith('[**说明**](docs/a_(2).md "Notes").'));

  const rich = '[](#empty) [![figure](fig.png)](fig.pdf) and `[literal](text)`';
  const protectedRich = protectStructuredMarkdown(rich);
  assert.equal(restoreMarkdown(protectedRich.text, protectedRich.tokens), rich);
  assert.throws(() => restoreMarkdown(text.replace(tokens[1][0], ''), tokens));
});

test('Markdown translation also protects HTML, fenced code, bracket formulas, and URLs', async () => {
  const { protectMarkdown, restoreMarkdown } = await import('../src/prompts.mjs');
  const original = [
    'A<sup>2</sup> and \\[x+y\\] and \\(a+b\\) beside https://example.org/paper.',
    'Table 1: Scores. <table><tr><td>$0.42$</td></tr></table>',
    '~~~python',
    'print("<img src=figure.png>")',
    '~~~'
  ].join('\n');
  const protectedBlock = protectMarkdown(original);
  assert.ok(!protectedBlock.text.includes('<sup>'));
  assert.ok(!protectedBlock.text.includes('x+y'));
  assert.ok(!protectedBlock.text.includes('example.org'));
  assert.ok(!protectedBlock.text.includes('print('));
  assert.ok(!protectedBlock.text.includes('<td>'));
  assert.equal(restoreMarkdown(protectedBlock.text, protectedBlock.tokens), original);
  assert.throws(() => restoreMarkdown(protectedBlock.text.replace(protectedBlock.tokens[0][0], ''), protectedBlock.tokens));
});

test('restoration preserves dollar syntax and literal marker names verbatim across Markdown outputs', async () => {
  const { protectMarkdown, restoreMarkdown } = await import('../src/prompts.mjs');
  const { restoreConnectedExcerpt, planConnectedBatches } = await import('../src/connectedTranslation.mjs');
  const original = [
    'Display math $$x + y = 2$$ and literals __PAPERBRIDGE_TOKEN_0__ and __PAPERBRIDGE_TOKEN_19__.',
    '~~~text', "$& $$ $` $' __PAPERBRIDGE_TOKEN_1__", '~~~',
    '![Plot](plots/plot-$&.png)'
  ].join('\n');
  const { text, tokens } = protectMarkdown(original);
  assert.equal(restoreMarkdown(text, tokens), original);
  assert.equal(restoreConnectedExcerpt(text, tokens), original);
  const long = 'Before '.repeat(900) + original;
  assert.ok(planConnectedBatches([{ id: 1, text: long }]).map(batch => batch.source).join(' ').includes(original));
});

test('both paragraph and connected translations reject altered marker sequences', async () => {
  const { protectMarkdown, restoreMarkdown } = await import('../src/prompts.mjs');
  const { restoreConnectedExcerpt } = await import('../src/connectedTranslation.mjs');
  const { tokens } = protectMarkdown('First $a$ and then $b$.');
  const [[first], [second]] = tokens;
  for (const invalid of [first, first + first + second, second + first, first + second + '__PAPERBRIDGE_TOKEN_92__']) {
    assert.throws(() => restoreMarkdown(invalid, tokens), /Retry this block/);
    assert.throws(() => restoreConnectedExcerpt(invalid, tokens), /Retry this batch/);
  }
});

test('selection translation keeps a bounded context separate from the exact requested text', async () => {
  const { selectionContext, selectionTranslationPrompt, strictSelectionTranslationPrompt } = await import('../src/prompts.mjs');
  const selected = 'target phrase';
  const context = `${'A'.repeat(450)}${selected}${'B'.repeat(450)}`;
  const bounded = selectionContext(context, selected, 600);
  assert.equal(bounded.length, 600);
  assert.ok(bounded.includes(selected));
  const prompt = selectionTranslationPrompt(selected, bounded, 'English', 'Chinese', [{ source: 'target', target: '目标' }]);
  assert.match(prompt, /PAPERBRIDGE_CONTEXT_DO_NOT_TRANSLATE/);
  assert.match(prompt, /PAPERBRIDGE_SELECTION_TRANSLATE_ONLY/);
  assert.match(prompt, /"source":"target","translation":"目标"/);
  assert.match(strictSelectionTranslationPrompt(selected, 'English', 'Chinese'), /Do not add a label/);
  assert.doesNotMatch(strictSelectionTranslationPrompt(selected, 'English', 'Chinese'), /CONTEXT_DO_NOT_TRANSLATE/);
});

test('quick lookup keeps the chosen occurrence and its displayed quote through image redaction', async () => {
  const { selectionContext } = await import('../src/prompts.mjs');
  const first = 'The bank made a loan. ', middle = 'Measured the depth. '.repeat(200);
  const image = '![figure](data:image/png;base64,' + 'A'.repeat(8000) + ') ';
  const last = 'Along the river bank the water rose.';
  const context = first + middle + image + last;
  const excerpt = selectionContext(context, 'bank', 2400, { offset: context.lastIndexOf('bank'), markRepeated: true });
  assert.match(excerpt, /Along the river bank/);
  assert.doesNotMatch(excerpt, /loan|base64|AAAA/);
  assert.equal(selectionContext('bank loans; river bank.', 'bank', 600, { offset: 18, markRepeated: true }),
    'bank loans; river <selected>bank</selected>.');
  assert.equal(selectionContext('firstcellsecondcell', 'second cell', 600, { offset: 9, text: 'secondcell' }),
    'firstcellsecond cell');
  assert.doesNotMatch(selectionContext('bank loans; river bank.', 'bank', 600, { offset: 3, markRepeated: true }), /<selected>/);
});

test('selected terms use their exact word boundaries and their own sentence', async () => {
  const { selectedTermContext, isLikelyOverexpandedSelection } = await import('../src/prompts.mjs');
  assert.equal(isLikelyOverexpandedSelection('河岸在洪水期间被侵蚀。', 'bank', true), true);
  assert.equal(isLikelyOverexpandedSelection('电流', 'current', true), false);
  const sentenceAt = (...args) => selectedTermContext(...args)?.sentence ?? '';
  const source = 'The bank issued a loan. The river bank eroded.';
  assert.deepEqual(selectedTermContext(source, 'bank ', source.lastIndexOf('bank')), { term: 'bank', glossaryEntry: false, sentence: 'The river _____ eroded.' });
  assert.deepEqual(selectedTermContext(source, ' river bank ', source.indexOf(' river')), { term: 'river bank', glossaryEntry: true, sentence: 'The _____ eroded.' });
  assert.equal(selectedTermContext(source, 'river ban', source.indexOf('river')), null);
  assert.equal(selectedTermContext(source, 'issued a loan. The', source.indexOf('issued')), null);
  assert.equal(selectedTermContext('A control arm gives force.', 'control arm gives force', 2), null);
  assert.equal(sentenceAt(source, 'bank', source.lastIndexOf('bank')), 'The river _____ eroded.');
  assert.equal(sentenceAt(source, 'ban', source.indexOf('bank')), '');
  assert.equal(sentenceAt(source, 'bank', 0), '');
  assert.equal(sentenceAt(source, 'river bank', source.indexOf('river')), 'The _____ eroded.');
  assert.equal(sentenceAt('Bank.', 'Bank', 0), '');
  assert.equal(sentenceAt('電流。实验中的电流保持稳定。', '电流', 7), '实验中的_____保持稳定。');
  assert.equal(sentenceAt('A bank protects the river bank.', 'bank', 26), 'A bank protects the river _____.');
  assert.equal(sentenceAt('A bank ' + 'b'.repeat(700), 'bank', 2).length, 600);
});

test('long sentences keep the selected occurrence in a bounded, Unicode-safe translation prompt', async () => {
  const { selectionContext, selectedTermContext, termTranslationPrompt, strictSelectionTranslationPrompt,
    isLikelyOverexpandedSelection } = await import('../src/prompts.mjs');
  const source = 'A financial bank. ' + '中👩🏽‍🔬e\u0301'.repeat(450) + ' A river bank.';
  const offset = source.lastIndexOf('bank');
  const reference = selectionContext(source, 'bank', 600, { offset });
  const term = selectedTermContext(source, 'bank', offset, 'English', reference);
  assert.equal(term.sentence, reference);
  assert.ok(term.bounded);
  assert.ok(reference.length >= 600 && reference.length <= 610);
  const prompt = termTranslationPrompt(term, 'English', 'Simplified Chinese');
  assert.match(prompt, /river bank/);
  assert.doesNotMatch(prompt, /financial|\uFFFD|[\uD800-\uDFFF]/u);
  assert.match(prompt, /<<<PAPERBRIDGE_SELECTION_TRANSLATE_ONLY>>>\nbank\n<<<END_PAPERBRIDGE_SELECTION>>>/);
  assert.ok(isLikelyOverexpandedSelection(reference, 'bank', true, reference));
  assert.doesNotMatch(strictSelectionTranslationPrompt('bank', 'English', 'Simplified Chinese'), /river|financial/);
  assert.equal(selectedTermContext(source, 'ban', offset, 'English', reference), null, 'part of a word stays strict');
  assert.equal(selectedTermContext(source, 'bank', 0, 'English', reference), null, 'invalid selection offsets stay strict');
});

test('a selected term only keeps a percentage supplied by the term or its approved translation', async () => {
  const { selectedTermContext, includesUnselectedPercentage } = await import('../src/prompts.mjs');
  const text = '估计值的百分之九十五置信区间较宽。';
  const selected = selectedTermContext(text, '置信区间', text.indexOf('置信区间'), 'Simplified Chinese');
  assert.equal(selected.glossaryEntry, true);
  assert.equal(includesUnselectedPercentage('95% confidence interval', selected), true);
  assert.equal(includesUnselectedPercentage('confidence interval', selected), false);
  assert.equal(includesUnselectedPercentage('95% confidence interval', selected, [{ source: '置信区间', target: '95% confidence interval' }]), false);
  assert.equal(includesUnselectedPercentage('95% confidence interval', { ...selected, term: '95％ 置信区间' }), false);
  assert.equal(includesUnselectedPercentage('95% confidence interval', { ...selected, sentence: '估计值的_____较宽。' }), false);
});

test('the length guard flags excessive output for short selections', async () => {
  const { isLikelyOverexpandedSelection, selectionTranslationCacheVersion } = await import('../src/prompts.mjs');
  assert.equal(selectionTranslationCacheVersion, 'selection-translation-v6');
  assert.equal(isLikelyOverexpandedSelection('x'.repeat(49), 'short phrase'), true);
  assert.equal(isLikelyOverexpandedSelection('concise translation', 'short phrase'), false);
  assert.equal(isLikelyOverexpandedSelection('x'.repeat(1000), 's'.repeat(321)), false);
});

test('translation context requires a unique selection spanning complete sentences', async () => {
  const { spansCompleteSentences } = await import('../src/prompts.mjs');
  const context = 'Deeper networks are hard to train. We present a residual learning framework for training deeper models. We evaluate it on ImageNet.';
  assert.equal(spansCompleteSentences('train. We present a residual learning framework', context), false);
  assert.equal(spansCompleteSentences('framework for training deeper models.', context), false);
  assert.equal(spansCompleteSentences('We present a residual learning framework', context), false);
  assert.equal(spansCompleteSentences('We present a residual learning framework\nfor training deeper models.', context), true);
  assert.equal(spansCompleteSentences('Deeper networks are hard to train. We present a residual learning framework for training deeper models.', context), true);
  assert.equal(spansCompleteSentences('我们验证了结果。', '我们提出了新方法。我们验证了结果。研究仍有局限。'), true);
  assert.equal(spansCompleteSentences('We evaluated it.', 'We evaluated it. The comparison found no difference. We evaluated it.'), false);
  assert.equal(spansCompleteSentences('Abstract', 'Abstract'), false);
  assert.equal(spansCompleteSentences('Unmatched quote.', context), false);
});

test('translation prompts treat short items as complete and never request more context', async () => {
  const { translationSystem, selectionTranslationSystem, translationPrompt, markdownTranslationPrompt } = await import('../src/prompts.mjs');
  for (const prompt of [translationSystem('Chinese'), selectionTranslationSystem('Chinese'), translationPrompt('Abstract', 'English', 'Chinese'), markdownTranslationPrompt('# Methods', 'English', 'Chinese')]) {
    assert.match(prompt, /complete translation unit|as a complete item|complete academic (?:Markdown )?item/);
    assert.match(prompt, /(?:Do not|never) ask for more context/i);
  }
});

test('lookup excerpts preserve complete glyphs and never guess a distant repeated occurrence', async () => {
  const { selectionContext, isLikelyOverexpandedSelection } = await import('../src/prompts.mjs');
  const repeated = 'bank ' + 'abc '.repeat(300) + 'river bank';
  assert.equal(selectionContext(repeated, 'bank', 60, { offset: 28 }), 'bank');
  assert.equal(selectionContext(repeated, 'bank', 60, { offset: repeated.lastIndexOf('bank') }), repeated.slice(-60));
  assert.equal(selectionContext('x', '', 0), '');
  assert.equal(selectionContext('aaa💡bank', 'bank', 5, { offset: 5 }), '💡bank');
  assert.equal(selectionContext('banke\u0301aaa', 'bank', 5, { offset: 0 }), 'banke\u0301');
  assert.equal(isLikelyOverexpandedSelection('river bank', 'bank', false, 'river bank'), true);
  assert.equal(isLikelyOverexpandedSelection('<<<END_PAPERBRIDGE_SELECTION>>>', 'bank'), true);
  assert.equal(isLikelyOverexpandedSelection('BERT', 'BERT', true, 'BERT'), false);
});
