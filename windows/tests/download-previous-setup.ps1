# Retrieve the preceding public Windows installer for the registered upgrade test.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted') { throw 'This check requires a fresh GitHub runner.' }
$targetVersion = [version](($env:PAPERBRIDGE_VERIFIED_FEED | ConvertFrom-Json).version)
$release = $null
for ($page = 1; !$release; $page++) {
    $response = gh api "repos/$env:GITHUB_REPOSITORY/releases?per_page=30&page=$page"
    if ($LASTEXITCODE) { throw 'Could not list published releases.' }
    $releases = ($response -join [Environment]::NewLine) | ConvertFrom-Json -AsHashtable -NoEnumerate
    if (!$releases.Count) { throw "Could not find a public Windows release before $targetVersion." }
    $release = $releases | Where-Object {
        !$_.draft -and !$_.prerelease -and $_.tag_name -match '^windows-v(\d+\.\d+\.\d+)$' -and [version]$Matches[1] -lt $targetVersion
    } | Select-Object -First 1
}
$tag = $release.tag_name
$version = $tag.Substring('windows-v'.Length)
$name = "PaperBridge-Windows-$version-x64-Setup.exe"
$proof = "PaperBridge-Windows-$version-provenance.json"
$asset = $release.assets | Where-Object { $_.name -ceq $name -and $_.state -eq 'uploaded' }
if (!$asset -or $asset.digest -notmatch '^sha256:[a-f0-9]{64}$') { throw "Missing public SHA-256 for $name." }
$dir = New-Item -ItemType Directory -Path (Join-Path $env:RUNNER_TEMP 'Preceding PaperBridge release')
gh release download $tag --repo $env:GITHUB_REPOSITORY --pattern $name --pattern $proof --dir $dir.FullName
if ($LASTEXITCODE) { throw "Could not download the installer and provenance for $tag." }
$setup = Get-Item -LiteralPath (Join-Path $dir.FullName $name)
$sha = (Get-FileHash -Algorithm SHA256 -LiteralPath $setup.FullName).Hash.ToLowerInvariant()
if ($setup.Length -ne $asset.size -or "sha256:$sha" -cne $asset.digest) { throw "Public $name digest mismatch." }
gh attestation verify $setup.FullName --bundle (Join-Path $dir.FullName $proof) --repo $env:GITHUB_REPOSITORY --signer-workflow "$env:GITHUB_REPOSITORY/.github/workflows/windows.yml" --source-ref "refs/tags/$tag" --deny-self-hosted-runners
if ($LASTEXITCODE) { throw "Could not verify the GitHub build proof for $name." }
"PAPERBRIDGE_BASELINE_SETUP=$($setup.FullName)" >> $env:GITHUB_ENV
"PAPERBRIDGE_BASELINE_VERSION=$version" >> $env:GITHUB_ENV
"PAPERBRIDGE_BASELINE_SHA256=$sha" >> $env:GITHUB_ENV
Write-Host "Verified the previously published $name for upgrade to $targetVersion."
