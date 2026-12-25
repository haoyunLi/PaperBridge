const localOnly = 'PaperBridge only connects to a local Ollama HTTP or HTTPS server.';

// Validate the configured address both before persisting it and before every
// request. Never turn an explicitly blocked address into a request elsewhere.
function localEndpoint(value) {
  let url;
  try { url = new URL(value); }
  catch { throw new Error(localOnly); }
  const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.hostname.endsWith('.localhost');
  if (!['http:', 'https:'].includes(url.protocol) || !localHost || url.username || url.password || url.search || url.hash) {
    throw new Error(localOnly);
  }
  return url;
}

export function savedOllamaEndpoint(value) {
  if (typeof value !== 'string' || !value) return '';
  try { localEndpoint(value); return value; }
  catch { return ''; }
}

export function localOllamaURL(value = 'http://localhost:11434', endpoint) {
  const url = localEndpoint(value);
  if (endpoint !== '/' && !/^api\/[a-z]+$/.test(endpoint)) throw new Error('Invalid local Ollama API path.');
  url.pathname = url.pathname.replace(/\/+$/, '') + '/' + (endpoint === '/' ? '' : endpoint);
  return url;
}
