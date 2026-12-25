const { test } = require('node:test');
const assert = require('node:assert/strict');
const { publishedDownloads } = require('../scripts/verify-published-release.cjs');

function example() {
  const version = '0.2.170';
  const tag = 'windows-v' + version;
  const feed = { version, files: {
    Setup: { size: 124000001, sha256: '1'.repeat(64) },
    Portable: { size: 122000002, sha256: '2'.repeat(64) }
  } };
  const assets = Object.entries(feed.files).flatMap(([kind, file]) => {
    const name = 'PaperBridge-Windows-' + version + '-x64-' + kind + '.exe';
    const url = 'https://github.com/haoyunLi/PaperBridge/releases/download/' + tag + '/' + name;
    return [
      { name, state: 'uploaded', size: file.size, digest: 'sha256:' + file.sha256, browser_download_url: url },
      { name: name + '.sha256', state: 'uploaded', browser_download_url: url + '.sha256' }
    ];
  });
  return { feed, release: { draft: false, prerelease: false, tag_name: tag, assets } };
}

test('the published check selects Setup and Portable for the exact expected stable version', () => {
  const { feed, release } = example();
  release.assets.reverse();
  const [setup, portable] = publishedDownloads(feed, release, feed.version);
  assert.match(setup.url, /-Setup\.exe$/);
  assert.match(portable.url, /-Portable\.exe$/);
  assert.equal(portable.file.sha256, feed.files.Portable.sha256);
  assert.throws(() => publishedDownloads(feed, release, '0.2.171'), /live update feed lists 0.2.170/);
});

test('the published check refuses ambiguous releases, drafts and previews', () => {
  const { feed, release } = example();
  for (const changes of [{ draft: true }, { prerelease: true }, { draft: undefined }, { prerelease: undefined },
    { tag_name: 'windows-v0.2.171' }, { tag_name: 'v1.11.0' }]) {
    assert.throws(() => publishedDownloads(feed, { ...release, ...changes }), /stable GitHub release/);
  }
});

test('both executables must agree with the feed and have one uploaded binary and checksum each', () => {
  for (const i of [0, 2]) {
    for (const mutate of [
      a => { delete a[i].digest; },
      a => { a[i].digest = 'sha256:' + 'f'.repeat(64); },
      a => { a[i].size++; },
      a => { a[i].state = 'new'; },
      a => { a[i + 1].state = 'new'; },
      a => { a[i].browser_download_url = 'https://example.org/Setup.exe'; },
      a => { a[i + 1].browser_download_url = a[i].browser_download_url; },
      a => { a.splice(i + 1, 1); },
      a => { a.push(a[i]); },
      a => { a.push(a[i + 1]); }
    ]) {
      const { feed, release } = example();
      mutate(release.assets);
      assert.throws(() => publishedDownloads(feed, release), /metadata differ|release asset|stable GitHub release/);
    }
  }
});
