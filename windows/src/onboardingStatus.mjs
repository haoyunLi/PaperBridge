import { isMineruReady } from '../electron/mineru-readiness.mjs';
import { hasOllamaModel } from '../electron/ollama-models.mjs';
import { TRANSLATION_MODELS, ASSISTANT_MODELS } from './modelCatalog.mjs';

const status = (label, state = 'idle', detail = label) => ({ label, state, detail });
const checkingTools = status('Checking…');
const attention = status('Needs attention', 'error');

// Step indicators reflect the detected tools, never the order in which the user visited them.
export function guideStatuses({ diagnosis, settings, models, checking, active, failed }) {
  const connected = diagnosis?.ollama?.running === true;
  const parserReady = isMineruReady(diagnosis?.mineru);
  const required = settings.pdfExtractionMode === 'mineruOnly';
  function runtime() {
    if (active?.kind === 'ollama') return status('Setting up…', 'busy');
    if (checking) return checkingTools;
    if (connected) return status('Connected', 'ready');
    if (failed === 'ollama' || !diagnosis) return attention;
    return status(diagnosis.ollama?.installed ? 'Installed · offline' : 'Not installed');
  }
  function parser() {
    if (active?.kind === 'mineru') return status('Installing…', 'busy');
    if (checking) return checkingTools;
    if (failed === 'mineru' || !diagnosis) return attention;
    if (parserReady) return status(settings.pdfExtractionMode === 'pdfOnly' ? 'Installed · off' : 'Installed', 'ready');
    if (diagnosis.mineru?.installed) return attention;
    return required ? status('Required by settings', 'error') : status('Optional', 'idle', 'Using built-in PDF reader');
  }
  function model(catalog, role) {
    if (catalog.some(item => item.id === active?.id)) return status('Downloading…', 'busy');
    if (checking) return checkingTools;
    if (catalog.some(item => item.id === failed)) return attention;
    if (!connected) return status('Ollama offline');
    const selected = settings[role];
    const assistant = role === 'explainModel';
    if (hasOllamaModel(models, selected)) {
      const summary = settings.summaryModel || settings.translationModel;
      const lookup = settings.quickLookupModel || settings.translationModel;
      const detail = assistant && (summary !== selected || lookup !== selected)
        ? `Summary · ${summary} / Explain · ${selected} / Quick lookup · ${lookup}` : selected;
      return status(assistant && selected === settings.translationModel ? 'Uses translation model' : 'Selected', 'ready', detail);
    }
    if (catalog.some(item => hasOllamaModel(models, item.id))) return status('Choose a model');
    return status(assistant ? 'Optional' : 'No model selected');
  }
  return [null, runtime(), model(TRANSLATION_MODELS, 'translationModel'), parser(), model(ASSISTANT_MODELS, 'explainModel'), null];
}

export function parserGuide(mode) {
  if (mode === 'mineruOnly') return 'MinerU only is selected. To extract selectable PDF text without MinerU, change the extraction mode in Settings → Parsing.';
  if (mode === 'pdfOnly') return 'Selectable PDF text only is selected. MinerU and OCR stay off until you change the extraction mode in Settings → Parsing.';
  return 'MinerU is optional. The built-in PDF reader can extract selectable text and show original pages. Image-only scans need OCR for translation.';
}
