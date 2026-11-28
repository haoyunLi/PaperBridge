const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { isMineruReady } = require('./mineru-readiness.mjs');
const { mineruPaths, managedMineruAvailable } = require('./mineru-installation.cjs');

const exec = promisify(execFile);

const pythonVersionDir = /^Python3\d{1,2}t?(?:-(?:32|64|arm64))?$/i;

const managerVersionDir = /^pythoncore-3\.(\d{1,2}t?)(?:-(?:32|64|arm64))?$/i;

function pathDirectories(environment) {
  return String(environment.PATH || environment.Path || '').split(path.delimiter)
    .map(directory => directory.trim().replace(/^"|"$/g, '')).filter(Boolean);
}

function userPythonBase(environment) {
  return environment.PYTHONUSERBASE || (environment.APPDATA && path.join(environment.APPDATA, 'Python'));
}

function pythonScriptDirectories(root, fileSystem, pattern = pythonVersionDir) {
  if (!root || !path.isAbsolute(root)) return [];
  try {
    return fileSystem.readdirSync(root, { withFileTypes: true })
      .filter(entry => (entry.isDirectory() || entry.isSymbolicLink()) && pattern.test(entry.name))
      .map(entry => entry.name).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
      .map(name => path.join(root, name, 'Scripts'));
  } catch { return []; }
}

function candidates(configured, toolsRoot, environment = process.env, fileSystem = fs) {
  const selected = String(configured || '').trim();
  if (selected && !/^(?:mineru|mineru\.exe)$/i.test(selected)) return [{ executable: path.resolve(selected), source: 'configured' }];
  const result = [];
  if (toolsRoot) result.push({ executable: path.join(toolsRoot, 'mineru', 'Scripts', 'mineru.exe'), source: 'managed' });
  for (const directory of pathDirectories(environment)) {
    result.push({ executable: path.join(directory, 'mineru.exe'), source: 'path' });
  }
  const localPython = environment.LOCALAPPDATA && path.join(environment.LOCALAPPDATA, 'Programs', 'Python');
  for (const root of [userPythonBase(environment), localPython]) {
    for (const directory of pythonScriptDirectories(root, fileSystem)) {
      result.push({ executable: path.join(directory, 'mineru.exe'), source: 'python' });
    }
  }
  if (environment.LOCALAPPDATA) {
    const root = path.join(environment.LOCALAPPDATA, 'Python');
    for (const directory of pythonScriptDirectories(root, fileSystem, managerVersionDir)) {
      result.push({ executable: path.join(directory, 'mineru.exe'), source: 'python' });
    }
  }
  const seen = new Set();
  return result.filter(candidate => {
    const key = path.resolve(candidate.executable).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function managerInterpreters(environment = process.env) {
  const directories = pathDirectories(environment);
  if (environment.LOCALAPPDATA) directories.push(path.join(environment.LOCALAPPDATA, 'Microsoft', 'WindowsApps'));
  const manager = directories.filter(directory => path.isAbsolute(directory))
    .map(directory => path.join(directory, 'pymanager.exe')).find(file => fs.existsSync(file));
  if (!manager) return [];
  try {
    // "list" reads installed runtimes, including custom locations, without launching Python.
    const { stdout } = await exec(manager, ['list', '--format=exe'], {
      env: { ...environment, PYTHON_MANAGER_AUTOMATIC_INSTALL: 'false', PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
      timeout: 4000, windowsHide: true, encoding: 'utf8'
    });
    return stdout.split(/\r?\n/).map(line => line.trim()).filter(file =>
      path.isAbsolute(file) && /^python(?:3(?:\.\d+)?t?)?\.exe$/i.test(path.basename(file)) && isFile(file));
  } catch { return []; }
}

async function* discoveryCandidates(configured, toolsRoot, environment, fileSystem, listInterpreters) {
  const initial = candidates(configured, toolsRoot, environment, fileSystem);
  yield* initial;
  if (initial[0]?.source === 'configured') return;
  const seen = new Set(initial.map(item => path.resolve(item.executable).toLowerCase()));
  for (const python of await listInterpreters(environment)) {
    const executable = path.join(path.dirname(python), 'Scripts', 'mineru.exe');
    const key = path.resolve(executable).toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      yield { executable, source: 'python' };
    }
  }
}

function mineruPythonEnvironment(executable, environment = process.env) {
  if (process.platform !== 'win32' || !executable || !path.isAbsolute(executable)) return environment;
  const scripts = path.dirname(executable);
  if (path.basename(scripts).toLowerCase() !== 'scripts') return environment;
  const root = path.dirname(scripts);
  const packages = path.join(root, 'Lib', 'site-packages');
  if (packages.length + 128 < 260 || !fs.existsSync(path.join(root, 'pyvenv.cfg'))) return environment;
  // Python's ordinary import path can hide installed modules at MAX_PATH. Keep explicit
  // Python paths first and expose this interpreter's own packages using an extended path.
  return { ...environment, PYTHONPATH: [environment.PYTHONPATH, path.toNamespacedPath(packages)].filter(Boolean).join(path.delimiter) };
}

async function probeVersion(executable, toolsRoot) {
  const options = { timeout: 15000, windowsHide: true };
  try {
    const { stdout } = await exec(executable, ['version', '--json'], { ...options, env: mineru4Environment(toolsRoot, 'auto', executable) });
    const version = JSON.parse(stdout).mineru_version;
    if (typeof version === 'string') return `MinerU ${version}`;
  } catch { /* Legacy MinerU uses --version. */ }
  const result = await exec(executable, ['--version'], { ...options, env: mineruPythonEnvironment(executable) });
  return String(result.stdout || result.stderr || '').trim().slice(0, 200);
}

function mineru4Environment(toolsRoot, backend, executable) {
  const home = path.join(toolsRoot, 'mineru4-data');
  const env = {
    ...process.env,
    // MinerU creates long model-derived filenames under this directory on Windows.
    MINERU_HOME: path.toNamespacedPath(home),
    MINERU_TELEMETRY_DISABLED: '1',
    MINERU_MODEL_SMALL_BACKEND: 'onnx',
    MINERU_MODEL_ONNX_DEVICE: backend === 'pipeline' ? 'cpu' : 'auto',
    PYTHONUTF8: '1'
  };
  // An explicit config path must already exist. Use the default in the private home.
  delete env.MINERU_CONFIG;
  delete env.MINERU_MODEL_STACK;
  return mineruPythonEnvironment(executable, env);
}

function createMineruStaging(detected, temporary, localAppData) {
  const prefix = 'paperbridge-mineru-';
  let root = path.resolve(temporary);
  if (process.platform === 'win32' && detected.kitExecutable) {
    // MinerU's ZIP writer joins "images/name.jpg" to its output directory.
    // Windows only accepts those embedded forward slashes in ordinary DOS/UNC paths.
    const ordinary = value => value.replace(/^\\\\\?\\UNC\\/i, '\\\\').replace(/^\\\\\?\\(?=[a-z]:\\)/i, '');
    root = ordinary(root);
    // Leave room under MAX_PATH for MinerU's nested temporary files on machines
    // with long paths disabled. Prefer the user's configured TEMP when it fits.
    const nestedImage = path.join(prefix + 'XXXXXX', 'output', '.mineru-kit-XXXXXXXX', 'images', 'page_123456_chart_123456.jpg');
    if (path.join(root, nestedImage).length >= 260 && localAppData && path.isAbsolute(localAppData)) {
      const fallback = path.join(ordinary(localAppData), 'Temp');
      if (fallback.length < root.length) {
        try {
          fs.mkdirSync(fallback, { recursive: true });
          return { root: fallback, directory: fs.mkdtempSync(path.join(fallback, prefix)) };
        } catch { /* The configured TEMP can still work when long paths are enabled. */ }
      }
    }
  }
  return { root, directory: fs.mkdtempSync(path.join(root, prefix)) };
}

function mineruInvocation(detected, pdf, output, backend, toolsRoot, cpuFallback = false) {
  if (detected.kitExecutable) {
    const archive = path.join(output, 'paper.zip');
    return {
      command: detected.kitExecutable,
      args: ['parse', path.toNamespacedPath(pdf), '-o', archive, '--format', 'zip', '--pages', 'all', '--tier', 'basic', '--ocr-mode', 'auto'],
      env: mineru4Environment(toolsRoot, cpuFallback ? 'pipeline' : backend, detected.kitExecutable)
    };
  }
  const args = ['-p', pdf, '-o', output];
  if (backend === 'pipeline' || cpuFallback) args.push('-b', 'pipeline');
  // The legacy pipeline independently auto-selects CUDA unless its process is told to use CPU.
  const env = cpuFallback ? { ...process.env, MINERU_DEVICE_MODE: 'cpu' } : process.env;
  return { command: detected.executable, args, env: mineruPythonEnvironment(detected.executable, env) };
}

function isFile(file, fileSystem = fs) {
  try { return fileSystem.statSync(file).isFile(); } catch { return false; }
}

async function mineruPython(executable, environment = process.env, listInterpreters = managerInterpreters) {
  const directory = path.dirname(executable);
  const adjacent = path.join(directory, 'python.exe');
  if (isFile(adjacent)) return adjacent;
  if (path.basename(directory).toLowerCase() !== 'scripts') return '';
  // A system-wide pip install writes its launcher under Scripts and uses the
  // interpreter in the parent prefix. Confirm that prefix owns the package.
  const prefix = path.dirname(directory);
  const python = path.join(prefix, 'python.exe');
  if (isFile(python) && isFile(path.join(prefix, 'Lib', 'site-packages', 'mineru', '__init__.py'))) return python;

  // pip --user keeps the entry point and package under the user base. Its
  // distlib launcher records the interpreter immediately before the ZIP entry.
  const base = userPythonBase(environment);
  if (!base || !environment.LOCALAPPDATA || !pythonVersionDir.test(path.basename(prefix)) ||
      path.resolve(path.dirname(prefix)).toLowerCase() !== path.resolve(base).toLowerCase() ||
      !isFile(path.join(prefix, 'site-packages', 'mineru', '__init__.py'))) return '';
  try {
    if (fs.statSync(executable).size > 1024 * 1024) return '';
    const launcher = fs.readFileSync(executable);
    const header = /#!(?:"([^"\x00-\x1f]+)"|([^"\x00-\x1f]+))\r?\nPK\x03\x04/.exec(launcher.subarray(-65536).toString('utf8'));
    const recorded = header?.[1] || header?.[2];
    if (!recorded || !path.isAbsolute(recorded)) return '';
    if (!isFile(recorded)) return '';
    const owner = path.dirname(recorded);
    const ownerName = path.basename(owner);
    const ownerRoot = path.dirname(owner).toLowerCase();
    const version = path.basename(prefix).replace(/-(?:32|64|arm64)$/i, '').toLowerCase();
    if (path.basename(recorded).toLowerCase() === 'python.exe') {
      const classic = path.join(environment.LOCALAPPDATA, 'Programs', 'Python').toLowerCase();
      if (ownerRoot === classic && ownerName.replace(/-(?:32|64|arm64)$/i, '').toLowerCase() === version) return recorded;
      const manager = path.join(environment.LOCALAPPDATA, 'Python').toLowerCase();
      const match = managerVersionDir.exec(ownerName);
      if (ownerRoot === manager && match && 'python3' + match[1].toLowerCase() === version) return recorded;
    }
    const installed = await listInterpreters(environment);
    return installed.find(file => path.resolve(file).toLowerCase() === path.resolve(recorded).toLowerCase()) || '';
  } catch { /* Unknown launchers retain their normal import path. */ }
  return '';
}

async function detectMineruExecutable(configured, toolsRoot, options = {}) {
  const fileSystem = options.fileSystem || fs;
  const checkVersion = options.probeVersion || probeVersion;
  let firstUnchecked = null;
  let firstUnusable = null;
  let firstIncompatible = null;
  let managedUnavailable = '';
  const managed = toolsRoot && path.join(mineruPaths(toolsRoot).final, 'Scripts', 'mineru.exe').toLowerCase();
  const locations = discoveryCandidates(configured, toolsRoot, options.environment || process.env, fileSystem,
    options.listInterpreters || managerInterpreters);
  for await (const candidate of locations) {
    if (managed && path.resolve(candidate.executable).toLowerCase() === managed && !options.repairOwner) {
      try {
        if (!managedMineruAvailable(toolsRoot)) managedUnavailable = 'MinerU setup is running in another operation. Wait for it to finish.';
      } catch (error) { managedUnavailable = `Could not recover the previous MinerU installation: ${error.message}`; }
      if (managedUnavailable) continue;
    }
    if (!isFile(candidate.executable, fileSystem)) continue;
    let version;
    try { version = String(await checkVersion(candidate.executable, toolsRoot)).trim().slice(0, 200); }
    catch { version = 'The command did not start'; }
    const legacy = /(?:^|[\s,])3\.\d+(?:\.\d+)?$/.test(version);
    const modern = /(?:^|[\s,])4\.(?:[1-9]\d*)\.\d+(?:\.post\d+)?$/.test(version);
    const kit = path.join(path.dirname(candidate.executable), 'mineru-kit.exe');
    const kitExecutable = modern && isFile(kit, fileSystem) ? kit : '';
    const compatible = legacy || Boolean(kitExecutable);
    const reason = modern ? `MinerU at ${candidate.executable} is missing mineru-kit.exe beside it.`
      : `MinerU at ${candidate.executable} does not report a compatible 3.x or 4.1+ version.`;
    const found = { installed: true, compatible, executable: candidate.executable,
      version, source: candidate.source, kitExecutable, reason: compatible ? '' : reason };
    if (!compatible) {
      firstIncompatible ||= found;
      continue;
    }
    if (!options.probeRuntime) return found;
    found.runtime = await options.probeRuntime(found);
    if (isMineruReady(found)) {
      if (found.runtime?.checked) return found;
      firstUnchecked ||= found;
    } else firstUnusable ||= found;
  }
  // A working fallback avoids reinstalling a broken earlier PATH entry. Keep
  // unknown legacy launchers usable if no verified alternative exists.
  const fallback = firstUnchecked || firstUnusable || firstIncompatible;
  if (fallback) return fallback;
  const explicit = String(configured || '').trim();
  return { installed: false, compatible: false, executable: '', version: '', source: '',
    reason: managedUnavailable || (explicit && !/^(?:mineru|mineru\.exe)$/i.test(explicit) ? `Configured MinerU executable was not found: ${explicit}`
      : 'MinerU was not found in PaperBridge managed tools, on PATH or in the standard per-user Python directories. Install it in Local AI setup or enter its full path.') };
}

module.exports = { candidates, createMineruStaging, detectMineruExecutable, mineru4Environment, mineruInvocation, mineruPython, mineruPythonEnvironment };
