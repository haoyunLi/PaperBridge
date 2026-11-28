# Inspect the new reader or the native confirmation after ShellExecute on a clean Windows desktop.
$ErrorActionPreference = 'Stop'
$env:PSModulePath = "$PSHOME\Modules"
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted') { throw 'This check requires a disposable GitHub Windows runner.' }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$reportFile = Join-Path $PSScriptRoot '../test-artifacts/installed-update.json'
$report = Get-Content -LiteralPath $reportFile -Raw | ConvertFrom-Json
$desktop = [Windows.Automation.AutomationElement]::RootElement
$deadline = [DateTime]::UtcNow.AddSeconds(75)
$observed = @()
while ([DateTime]::UtcNow -lt $deadline) {
    $readers = @(Get-Process -Name PaperBridge -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 })
    foreach ($reader in $readers) {
        if ($reader.Id -eq $report.oldPID) { continue }
        $version = $reader.MainModule.FileVersionInfo.FileVersion
        if ($version -ne $report.to) { continue }
        $window = [Windows.Automation.AutomationElement]::FromHandle($reader.MainWindowHandle)
        $items = $window.FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition)
        $observed = @($items | ForEach-Object { $_.Current.Name } | Where-Object { $_ })
        if ($observed -match [regex]::Escape($report.savedNote)) {
            [ordered]@{ result = 'opened the updated portable reader'; version = $version; readerPid = $reader.Id; restoredNote = $true } | ConvertTo-Json -Compress
            [void]$reader.CloseMainWindow()
            exit 0
        }
    }
    if ($env:PAPERBRIDGE_PORTABLE_HANDOFF -eq 'portable-public') {
        $condition = New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::NameProperty, 'Windows Defender SmartScreen')
        $prompt = $desktop.FindFirst([Windows.Automation.TreeScope]::Descendants, $condition)
        if ($prompt -and !$prompt.Current.IsOffscreen) {
            [ordered]@{ result = 'requires Windows user confirmation'; prompt = $prompt.Current.Name } | ConvertTo-Json -Compress
            exit 0
        }
    }
    Start-Sleep -Milliseconds 400
}
Write-Error "The updated reader or the expected Windows confirmation did not appear. Reader text: $($observed -join ' | ')"
