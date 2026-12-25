// Maintainer check for the stable, publicly downloadable Windows release.
// Never launches Setup or alters the installed reader, its profile or its papers.
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createWriteStream } = require('node:fs');
const { pipeline } = require('node:stream/promises');
const { releaseFromFeed, selectWindowsRelease, updateDownload } = require('../electron/updates.cjs');
const { UpdateDownload } = require('../electron/update-download.cjs');

const api = 'https://api.github.com/repos/haoyunLi/PaperBridge';
const root = path.resolve(__dirname, '..');
const shell = 'pwsh.exe';
const artifacts = path.join(root, 'test-artifacts');

function publishedDownloads(feed, release, expectedVersion) {
  const listed = releaseFromFeed(feed, '0.0.0');
  if (expectedVersion && expectedVersion !== listed.latestVersion) {
    throw new Error('Expected Windows ' + expectedVersion + ' but the live update feed lists ' + listed.latestVersion);
  }
  const published = selectWindowsRelease([release], '0.0.0');
  if (release?.draft !== false || release?.prerelease !== false || published.tag !== listed.tag) {
    throw new Error('Expected a stable GitHub release matching the published Windows feed.');
  }
  return [false, true].map(portable => {
    const item = updateDownload(listed, portable);
    const file = item?.file;
    const actual = published.files?.[file?.name];
    if (!file || !actual || file.sha256 !== actual.sha256 || file.size !== actual.size) {
      throw new Error('Windows feed and public binary metadata differ.');
    }
    for (const suffix of ['', '.sha256']) {
      const assets = release.assets.filter(entry => entry.name === file.name + suffix);
      if (assets.length !== 1 || assets[0].state !== 'uploaded' || assets[0].browser_download_url !== item.url + suffix) {
        throw new Error('Missing, duplicate or unexpected release asset for ' + file.name + suffix);
      }
    }
    return item;
  });
}

async function request(url, accept, timeout = 30000) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeout),
    headers: { Accept: accept, 'User-Agent': 'PaperBridge-release-verification' }
  });
  if (!response.ok) throw new Error('GitHub returned HTTP ' + response.status + ' for ' + url);
  return response;
}

async function transfer({ file, url }, staged, signal) {
  const response = await request(url, 'application/octet-stream', 300000);
  let bytes = 0;
  await pipeline(response.body, async function* (source) {
    for await (const chunk of source) {
      bytes += chunk.length;
      if (bytes > file.size) throw new Error('Oversized asset ' + file.name);
      yield chunk;
    }
  }, createWriteStream(staged, { flags: 'wx' }), { signal });
}

async function saveBinary(item, directory, version) {
  const { file, url } = item;
  const line = (await (await request(url + '.sha256', 'text/plain')).text()).trim();
  if (line !== file.sha256 + '  ' + file.name) throw new Error('Incorrect public checksum for ' + file.name);
  // Exercise the same on-disk size, hash and GitHub build proof checks as the reader.
  const download = new UpdateDownload({ directory, transfer, notify() {} });
  await download.prepare(item, { manual: true });
  if (download.state.phase !== 'ready') throw new Error(download.state.message || 'Download did not complete.');
  const target = await download.verifiedFile(item.tag);
  const details = JSON.parse(execFileSync(shell, ['-NoProfile', '-NonInteractive', '-Command',
    "$ErrorActionPreference='Stop'; $f=Get-Item -LiteralPath $env:PAPERBRIDGE_ASSET; " +
    "[pscustomobject]@{version=$f.VersionInfo.ProductVersion;signature=(Get-AuthenticodeSignature -LiteralPath $f.FullName).Status.ToString()}|ConvertTo-Json -Compress"
  ], { encoding: 'utf8', windowsHide: true, env: { ...process.env, PAPERBRIDGE_ASSET: target } }));
  if (details.version !== version || !['Valid', 'NotSigned'].includes(details.signature)) {
    throw new Error('Unexpected version or signature status for ' + file.name + ' ' + JSON.stringify(details));
  }
  console.log('Verified', file.name, file.size, file.sha256, 'Authenticode', details.signature);
  return { ...file, url, ...details, githubProvenance: true };
}

async function run() {
  if (process.platform !== 'win32') throw new Error('Run the public startup check on Windows.');
  const feed = await (await request(api + '/contents/windows/latest-release.json?ref=windows%2Fdesktop-app', 'application/vnd.github.raw+json')).json();
  const { tag } = releaseFromFeed(feed, '0.0.0');
  const release = await (await request(api + '/releases/tags/' + tag, 'application/vnd.github+json')).json();
  const downloads = publishedDownloads(feed, release, process.argv[2]);
  await fs.mkdir(artifacts, { recursive: true });
  const directory = await fs.mkdtemp(path.join(artifacts, 'public-' + feed.version + '-'));
  console.log('Checking', tag, 'in', directory);
  const files = [];
  for (const item of downloads) {
    const checked = await saveBinary(item, directory, feed.version);
    const asset = release.assets.find(entry => entry.name === checked.name);
    files.push({ ...checked, assetId: asset.id, githubDigest: asset.digest });
  }
  const portable = path.join(directory, downloads[1].file.name);
  const options = { stdio: 'inherit', cwd: root, windowsHide: true };
  execFileSync(shell, ['-NoProfile', '-NonInteractive', '-File', 'tests/launch-distribution.ps1',
    '-Executable', portable, '-CheckRelaunch', '-CheckExtractionWindow'], options);
  execFileSync(process.execPath, ['tests/portable-relaunch-pdf.cjs', portable], options);
  const report = { tag, releaseId: release.id, draft: release.draft, prerelease: release.prerelease,
    verifiedAt: new Date().toISOString(), files, portableRelaunchAndPdf: true, setupExecuted: false };
  await fs.writeFile(path.join(directory, 'verification.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('Verified public download, portable startup and PDF reopening.', directory);
}

if (require.main === module) run().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { publishedDownloads };
