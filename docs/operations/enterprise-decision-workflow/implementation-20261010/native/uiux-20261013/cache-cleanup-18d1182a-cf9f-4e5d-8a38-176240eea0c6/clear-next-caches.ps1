param([switch]$Preview)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2

$taskWorkspace = 'C:\Users\aquap\Documents\Codex\2026-10-07\task\enterprise-integration'
$taskAllowed = [IO.Path]::GetFullPath((Join-Path $taskWorkspace '.data\enterprise-test-runs'))
$taskPlan = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'cleanup-plan.json') -Encoding UTF8 -Raw | ConvertFrom-Json
if ($taskPlan.workspace -ne $taskWorkspace -or $taskPlan.allowedRoot -ne $taskAllowed) {
  throw 'Workspace does not match the reviewed cleanup plan.'
}

function Confirm-PreservedFiles {
  foreach ($taskCollection in @($taskPlan.sourceHashes, $taskPlan.protectedHashes, $taskPlan.configHashes)) {
    foreach ($taskProperty in $taskCollection.PSObject.Properties) {
      $taskInput = [IO.Path]::GetFullPath((Join-Path $taskWorkspace $taskProperty.Name))
      if (-not $taskInput.StartsWith($taskWorkspace + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Preserved input is outside the workspace.'
      }
      if ((Get-FileHash -LiteralPath $taskInput -Algorithm SHA256).Hash.ToLowerInvariant() -ne $taskProperty.Value) {
        throw ('Preserved input changed: ' + $taskProperty.Name)
      }
    }
  }
}

$taskActive = @(Get-CimInstance Win32_Process | Where-Object {
  $_.Name -match '^(node|python)\.exe$' -and $_.CommandLine -and
  $_.CommandLine.Replace('/', '\').IndexOf($taskWorkspace, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and
  $_.CommandLine -match 'fixture|uiux-next|enterprise-test-runs|next[\\/]dist[\\/]bin'
})
if ($taskActive.Count) { throw 'A verification process is running; stop before cleaning its build cache.' }
Confirm-PreservedFiles

$taskChecked = @()
foreach ($taskTarget in $taskPlan.targets) {
  $taskPath = [IO.Path]::GetFullPath($taskTarget.path)
  if (-not $taskPath.StartsWith($taskAllowed + '\', [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Cleanup target is outside the owned test-run root.'
  }
  $taskParts = $taskPath.Substring($taskAllowed.Length + 1).Split('\')
  if ($taskParts[0] -ne $taskTarget.runId -or $taskParts[0] -notmatch '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') {
    throw 'Cleanup target is not an owned UUID test run.'
  }
  $taskDevelopment = $taskParts.Count -eq 3 -and $taskParts[2] -eq 'dev'
  $taskCompiler = $taskParts.Count -eq 4 -and $taskParts[2] -eq 'cache' -and $taskParts[3] -in @('webpack', 'swc')
  if (-not ($taskDevelopment -or $taskCompiler)) { throw 'Target is not an approved Next compilation directory.' }
  if (-not (Test-Path -LiteralPath $taskPath)) { continue }
  $taskParent = $taskPath
  while ($taskParent.Length -ge $taskWorkspace.Length) {
    if ((Get-Item -LiteralPath $taskParent -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
      throw 'Do not clean a linked directory.'
    }
    if ($taskParent -eq $taskWorkspace) { break }
    $taskParent = [IO.Directory]::GetParent($taskParent).FullName
  }
  $taskItems = @(Get-ChildItem -LiteralPath $taskPath -Recurse -Force)
  if (@($taskItems | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint }).Count) {
    throw 'Do not clean a directory containing links.'
  }
  if (@($taskItems | Where-Object { $_.Name -in @('PG_VERSION', 'server-journal.json', 'playwright-results.json', 'coverage-final.json') }).Count) {
    throw 'Database or primary verification evidence found; leave this directory unchanged.'
  }
  foreach ($taskCollection in @($taskPlan.sourceHashes, $taskPlan.protectedHashes, $taskPlan.configHashes)) {
    foreach ($taskProperty in $taskCollection.PSObject.Properties) {
      $taskInput = [IO.Path]::GetFullPath((Join-Path $taskWorkspace $taskProperty.Name))
      if ($taskInput.StartsWith($taskPath + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Preserved input overlaps the cleanup target.'
      }
    }
  }
  $taskChecked += $taskPath
}

if ($Preview) {
  [pscustomobject]@{ count = $taskChecked.Count; plannedGB = [Math]::Round($taskPlan.targetBytes / 1e9, 3); paths = $taskChecked; deleted = $false } | ConvertTo-Json -Depth 4
  return
}

$taskRemoved = @()
$taskResultPath = Join-Path $PSScriptRoot 'manual-result.json'
try {
  foreach ($taskPath in $taskChecked) {
    $taskResolved = [IO.Path]::GetFullPath((Get-Item -LiteralPath $taskPath -Force).FullName)
    if ($taskResolved -ne $taskPath -or -not $taskResolved.StartsWith($taskAllowed + '\', [StringComparison]::OrdinalIgnoreCase)) {
      throw 'Resolved cleanup target changed.'
    }
    Remove-Item -LiteralPath $taskResolved -Recurse -Force
    if (Test-Path -LiteralPath $taskResolved) { throw 'Cleanup target was not removed completely.' }
    $taskRemoved += $taskResolved
    [pscustomobject]@{ removed = $taskRemoved; completed = $false } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $taskResultPath -Encoding UTF8
  }
  Confirm-PreservedFiles
  [pscustomobject]@{ removed = $taskRemoved; completed = $true; sourceUnchanged = $true; protected156Unchanged = $true; productionOutputsPreserved = $true } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $taskResultPath -Encoding UTF8
  Write-Output ('Cleanup complete: ' + $taskRemoved.Count + ' generated cache directories. Verification evidence and sources are unchanged.')
} catch {
  [pscustomobject]@{ removed = $taskRemoved; completed = $false; error = $_.Exception.Message } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $taskResultPath -Encoding UTF8
  throw
}
