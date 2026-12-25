# Retrieve the prior public release used at the start of the Windows upgrade.
param([ValidateSet('Setup', 'Portable')][string] $Edition = 'Setup')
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
$name = "PaperBridge-Windows-$version-x64-$Edition.exe"
$proof = "PaperBridge-Windows-$version-provenance.json"
$asset = $release.assets | Where-Object { $_.name -ceq $name -and $_.state -eq 'uploaded' }
if (!$asset -or $asset.digest -notmatch '^sha256:[a-f0-9]{64}$') { throw "Missing public SHA-256 for $name." }
$dir = New-Item -ItemType Directory -Path (Join-Path $env:RUNNER_TEMP 'Preceding PaperBridge release')
gh release download $tag --repo $env:GITHUB_REPOSITORY --pattern $name --pattern $proof --dir $dir.FullName
if ($LASTEXITCODE) { throw "Could not download $name and its provenance for $tag." }
$binary = Get-Item -LiteralPath (Join-Path $dir.FullName $name)
$sha = (Get-FileHash -Algorithm SHA256 -LiteralPath $binary.FullName).Hash.ToLowerInvariant()
if ($binary.Length -ne $asset.size -or "sha256:$sha" -cne $asset.digest) { throw "Public $name digest mismatch." }
gh attestation verify $binary.FullName --bundle (Join-Path $dir.FullName $proof) --repo $env:GITHUB_REPOSITORY --signer-workflow "$env:GITHUB_REPOSITORY/.github/workflows/windows.yml" --source-ref "refs/tags/$tag" --deny-self-hosted-runners
if ($LASTEXITCODE) { throw "Could not verify the GitHub build proof for $name." }
if ($Edition -eq 'Setup') {
    "PAPERBRIDGE_BASELINE_SETUP=$($binary.FullName)" >> $env:GITHUB_ENV
} else {
    # The outer launcher extracts this payload. Launch the published inner reader so
    # Playwright can supply the proposed release feed before public promotion.
    $payload = Join-Path $dir.FullName 'app-64.7z'
    $reader = Join-Path $dir.FullName 'reader'
    & 7z e -bso0 -bsp0 "-o$($dir.FullName)" $binary.FullName '$PLUGINSDIR\app-64.7z'
    if ($LASTEXITCODE) { throw "Could not extract the published portable payload." }
    & 7z x -bso0 -bsp0 "-o$reader" $payload
    if ($LASTEXITCODE) { throw "Could not extract the preceding portable reader." }
    $exe = Get-Item -LiteralPath (Join-Path $reader 'PaperBridge.exe')
    if ($exe.VersionInfo.FileVersion -ne $version) { throw "Unexpected extracted reader version." }
    "PAPERBRIDGE_TEST_EXECUTABLE=$($exe.FullName)" >> $env:GITHUB_ENV
    "PORTABLE_EXECUTABLE_FILE=$($binary.FullName)" >> $env:GITHUB_ENV
    "PORTABLE_EXECUTABLE_DIR=$($dir.FullName)" >> $env:GITHUB_ENV
}
"PAPERBRIDGE_BASELINE_VERSION=$version" >> $env:GITHUB_ENV
"PAPERBRIDGE_BASELINE_SHA256=$sha" >> $env:GITHUB_ENV
Write-Host "Verified the previously published $name for upgrade to $targetVersion."
