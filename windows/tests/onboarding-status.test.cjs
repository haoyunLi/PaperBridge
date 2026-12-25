const assert = require('node:assert/strict');
const test = require('node:test');
const helpers = import('../src/onboardingStatus.mjs');

const translation = 'translategemma:4b';
const settings = { translationModel: translation, summaryModel: translation, explainModel: translation, quickLookupModel: translation };
const runtime = { installed: true, running: true };
const parser = { installed: true, compatible: true };

test('Setup steps reflect connectivity, current selections and separate assistant roles', async () => {
  const { guideStatuses } = await helpers;
  const input = { diagnosis: { ollama: runtime, mineru: parser }, settings, models: [translation] };
  assert.deepEqual(guideStatuses(input).slice(1, 5).map(item => item.label),
    ['Connected', 'Selected', 'Installed', 'Uses translation model']);
  const mixed = guideStatuses({ ...input, settings: { ...settings, summaryModel: 'gemma3:4b' } });
  assert.match(mixed[4].detail, /Summary · gemma3:4b/);
  const offline = guideStatuses({ ...input, diagnosis: { ollama: { installed: true, running: false } } });
  assert.deepEqual(offline.slice(1, 5).map(item => item.label), ['Installed · offline', 'Ollama offline', 'Optional', 'Ollama offline']);
  assert.equal(guideStatuses({ ...input, models: ['translategemma:12b'] })[2].label, 'Choose a model');
  assert.equal(guideStatuses({ ...input, models: [] })[2].label, 'No model selected');
});

test('Setup distinguishes ignored, required, broken and actively installing parsers', async () => {
  const { guideStatuses, parserGuide } = await helpers;
  const state = (mineru, pdfExtractionMode, active) => guideStatuses({
    diagnosis: { ollama: runtime, mineru }, settings: { ...settings, pdfExtractionMode }, models: [], active
  })[3];
  assert.equal(state(parser, 'pdfOnly').label, 'Installed · off');
  assert.equal(state(null, 'mineruOnly').label, 'Required by settings');
  assert.equal(state(null, 'mineruPreferred').detail, 'Using built-in PDF reader');
  assert.equal(state({ ...parser, runtime: { unusable: true } }, 'mineruPreferred').state, 'error');
  assert.equal(state(null, 'mineruOnly', { kind: 'mineru' }).state, 'busy');
  assert.match(parserGuide('mineruOnly'), /MinerU only/);
  assert.match(parserGuide('pdfOnly'), /OCR stay off/);
});

test('Setup flags downloads and errors only on the relevant model step', async () => {
  const { guideStatuses } = await helpers;
  const input = { diagnosis: { ollama: runtime }, settings, models: [translation] };
  assert.equal(guideStatuses({ ...input, checking: true })[1].label, 'Checking…');
  assert.equal(guideStatuses({ ...input, active: { kind: 'ollama' } })[1].label, 'Setting up…');
  const state = guideStatuses({ ...input, active: { kind: 'model', id: 'qwen3:4b-instruct' }, failed: 'translategemma:12b' });
  assert.equal(state[2].state, 'error');
  assert.equal(state[4].label, 'Downloading…');
});
