param([Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference = 'Stop'
$specs = Get-Content (Join-Path $PSScriptRoot '../deckforge-ii-elgato-host/node-runtime.json') -Raw | ConvertFrom-Json -AsHashtable
$work = Join-Path ([IO.Path]::GetTempPath()) ('deckforge-ii-node-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $work -Force | Out-Null
try {
  $dst = [IO.Path]::GetFullPath($Destination)
  New-Item -ItemType Directory -Path $dst -Force | Out-Null
  foreach ($major in @('20','24')) {
    $spec = $specs[$major]
    $version = $spec.version
    $name = "node-v$version-win-x64"
    $archive = Join-Path $work "$name.zip"
    Invoke-WebRequest -Uri "https://nodejs.org/dist/v$version/$name.zip" -OutFile $archive
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $spec.archiveSHA256) { throw "Node archive checksum mismatch: $version" }
    Expand-Archive -LiteralPath $archive -DestinationPath $work
    $source = Join-Path $work $name
    $exe = Join-Path $source 'node.exe'
    if ((Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant() -ne $spec.exeSHA256) { throw "Node executable checksum mismatch: $version" }
    $target = Join-Path $dst $major
    New-Item -ItemType Directory -Path $target -Force | Out-Null
    Copy-Item -LiteralPath $exe -Destination $target
    Copy-Item -LiteralPath (Join-Path $source 'LICENSE') -Destination $target
    $actual = & (Join-Path $target 'node.exe') --version
    if ($LASTEXITCODE -ne 0 -or $actual -ne "v$version") { throw "Bundled Node launch mismatch: $version" }
    Write-Host "ELGATO_NODE_STAGE_OK: $version x64, official SHA256, license"
  }
} finally { Remove-Item -LiteralPath $work -Recurse -Force }
