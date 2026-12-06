param([string]$Editor = 'app/deckforge-ii-lab-build/editor/fonts', [string]$Manager = 'app/deckforge-ii-lab-build/fusion-manager/fonts', [switch]$VerifyOnly)
$ErrorActionPreference = 'Stop'
$sources = @(
  @{ Name='PretendardVariable.woff2'; Url='https://raw.githubusercontent.com/orioncactus/pretendard/7aeb0698819be2b4097dae8ec8fe6a795e5cf3ae/packages/pretendard/dist/web/variable/woff2/PretendardVariable.woff2'; Blob='49c54b5152a184a243e85f7281ed338b6569987e'; Min=2000000 },
  @{ Name='NotoSansSymbols.ttf'; Url='https://raw.githubusercontent.com/google/fonts/cc39c4c2c304bc368c9b7c311ea2bcc6013299fe/ofl/notosanssymbols/NotoSansSymbols%5Bwght%5D.ttf'; Blob='a0061bfbcbbec27bf2b280fc8c49ea42cf7cb7ab'; Min=300000 },
  @{ Name='NotoSansSymbols2-Regular.ttf'; Url='https://raw.githubusercontent.com/google/fonts/cc39c4c2c304bc368c9b7c311ea2bcc6013299fe/ofl/notosanssymbols2/NotoSansSymbols2-Regular.ttf'; Blob='caf89dd0e60e23ac39ce18da823095959d409437'; Min=1200000 }
)
function Assert-Font($File, $Font) {
  if (!(Test-Path -LiteralPath $File -PathType Leaf) -or (Get-Item -LiteralPath $File).Length -lt $Font.Min) { throw "Missing or incomplete font: $File" }
  $blob = (& git hash-object -- $File).Trim()
  if ($LASTEXITCODE -ne 0 -or $blob -ne $Font.Blob) { throw "Font integrity verification failed: $File ($blob)" }
}
if (!$VerifyOnly) {
  New-Item -ItemType Directory -Force $Editor,$Manager | Out-Null
  foreach ($font in $sources) {
    $file = Join-Path $Editor $font.Name
    Invoke-WebRequest -Uri $font.Url -OutFile $file -TimeoutSec 180 -MaximumRetryCount 3 -RetryIntervalSec 2
    Assert-Font $file $font
  }
  foreach ($name in @('PretendardVariable.woff2','Pretendard-LICENSE.txt','NotoSansSymbols.ttf','NotoSansSymbols2-Regular.ttf','Noto-Symbols-OFL.txt')) {
    Copy-Item -LiteralPath (Join-Path $Editor $name) -Destination (Join-Path $Manager $name) -Force
  }
}
foreach ($dir in @($Editor,$Manager)) {
  foreach ($font in $sources) { Assert-Font (Join-Path $dir $font.Name) $font }
  foreach ($name in @('Pretendard-LICENSE.txt','Noto-Symbols-OFL.txt')) {
    if (!(Test-Path -LiteralPath (Join-Path $dir $name) -PathType Leaf)) { throw "Required OFL license missing: $dir/$name" }
  }
}
Write-Host 'II_EMBEDDED_FONT_FILES_OK: pinned Pretendard Variable and Noto Symbols, editor and Fusion manager, verified Git blobs and licenses'
