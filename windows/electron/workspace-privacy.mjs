import { savedOllamaEndpoint } from './ollama-endpoint.mjs';

const record = value => value && typeof value === 'object' && !Array.isArray(value);
const privateFields = ['apiKey', 'openAIKey', 'openAIAPIKey', 'openAIConsent', 'isOpenAIOptInConfirmed'];

// Preserve object identity for clean records. Never search or replace source
// text, translated documents, notes or other user content.
export function safeStoredSettings(value) {
  if (!record(value)) return value;
  const endpoint = typeof value.ollamaBaseURL === 'string' ? savedOllamaEndpoint(value.ollamaBaseURL) : value.ollamaBaseURL;
  if (endpoint === value.ollamaBaseURL && !privateFields.some(key => Object.hasOwn(value, key))) return value;
  const clean = { ...value };
  if (Object.hasOwn(value, 'ollamaBaseURL')) clean.ollamaBaseURL = endpoint;
  for (const key of privateFields) delete clean[key];
  return clean;
}

// Older variant keys embed a JSON-encoded endpoint and explanation keys put
// the namespace in the third position. Keep the associated results, but never
// reassign them to another endpoint or merge two former accounts.
function privateCacheKey(key, explanation) {
  if (typeof key !== 'string' || !/[@?#]/.test(key)) return false;
  try {
    const fields = JSON.parse(key);
    const namespace = explanation ? fields[2] : JSON.parse(fields[1])[0];
    const address = typeof namespace === 'string' && namespace.split('|style:', 1)[0];
    return Boolean(address && /[@?#]/.test(address) && !savedOllamaEndpoint(address));
  } catch { return false; }
}

function cleanCache(cache, explanation = false) {
  if (!record(cache)) return cache;
  let clean = cache, serial = 0;
  for (const [key, item] of Object.entries(cache)) {
    if (!privateCacheKey(key, explanation) && !(explanation && privateCacheKey(item?.settingsKey, true))) continue;
    if (clean === cache) clean = { ...cache };
    let inactive;
    do { inactive = 'unavailable-endpoint-' + ++serial; } while (Object.hasOwn(clean, inactive));
    delete clean[key];
    clean[inactive] = explanation && record(item) ? { ...item, settingsKey: inactive } : item;
  }
  return clean;
}

function mapChanged(object, transform) {
  if (!record(object)) return object;
  let result = object;
  for (const [key, item] of Object.entries(object)) {
    const clean = transform(item);
    if (item === clean) continue;
    if (result === object) result = { ...object };
    result[key] = clean;
  }
  return result;
}

export function safeStoredPaper(value) {
  if (!record(value)) return value;
  const saved = safeStoredSettings(value);
  const taskSettings = safeStoredSettings(saved.taskSettings);
  const sourceSettings = mapChanged(saved.sourceSettings, safeStoredSettings);
  const outputVariants = mapChanged(saved.outputVariants, cleanCache);
  const paragraphExplanations = cleanCache(saved.paragraphExplanations, true);
  if (taskSettings === saved.taskSettings && sourceSettings === saved.sourceSettings &&
      outputVariants === saved.outputVariants && paragraphExplanations === saved.paragraphExplanations) return saved;
  return { ...saved, taskSettings, sourceSettings, outputVariants, paragraphExplanations };
}
