$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force build,fonts | Out-Null
Add-Type -AssemblyName System.Drawing
$source = [System.Drawing.Image]::FromFile((Join-Path $PSScriptRoot 'app.png'))
$images = @()
try {
  foreach ($size in @(16,24,32,48,64,128,256)) {
    $bitmap = [System.Drawing.Bitmap]::new($size,$size,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bitmap)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($source,0,0,$size,$size)
    $g.Dispose()
    $ms = [System.IO.MemoryStream]::new()
    $bitmap.Save($ms,[System.Drawing.Imaging.ImageFormat]::Png)
    $bitmap.Dispose()
    $images += @{Size=$size; Bytes=$ms.ToArray()}
    $ms.Dispose()
  }
} finally { $source.Dispose() }
$stream = [System.IO.File]::Create((Join-Path $PSScriptRoot 'build/app.ico'))
$writer = [System.IO.BinaryWriter]::new($stream)
try {
  $writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]$images.Count)
  $offset = 6 + 16*$images.Count
  foreach ($image in $images) {
    $s = if ($image.Size -eq 256) { 0 } else { $image.Size }
    $writer.Write([byte]$s); $writer.Write([byte]$s); $writer.Write([byte]0); $writer.Write([byte]0)
    $writer.Write([uint16]1); $writer.Write([uint16]32); $writer.Write([uint32]$image.Bytes.Length); $writer.Write([uint32]$offset)
    $offset += $image.Bytes.Length
  }
  foreach ($image in $images) { $writer.Write([byte[]]$image.Bytes) }
} finally { $writer.Dispose(); $stream.Dispose() }
# Identical licensed, pinned public fonts as the host; do not read any user's font files.
$sources = @(
  @{ Name='PretendardVariable.woff2'; Url='https://raw.githubusercontent.com/orioncactus/pretendard/7aeb0698819be2b4097dae8ec8fe6a795e5cf3ae/packages/pretendard/dist/web/variable/woff2/PretendardVariable.woff2'; Blob='49c54b5152a184a243e85f7281ed338b6569987e' },
  @{ Name='NotoSansSymbols.ttf'; Url='https://raw.githubusercontent.com/google/fonts/cc39c4c2c304bc368c9b7c311ea2bcc6013299fe/ofl/notosanssymbols/NotoSansSymbols%5Bwght%5D.ttf'; Blob='a0061bfbcbbec27bf2b280fc8c49ea42cf7cb7ab' },
  @{ Name='NotoSansSymbols2-Regular.ttf'; Url='https://raw.githubusercontent.com/google/fonts/cc39c4c2c304bc368c9b7c311ea2bcc6013299fe/ofl/notosanssymbols2/NotoSansSymbols2-Regular.ttf'; Blob='caf89dd0e60e23ac39ce18da823095959d409437' }
)
foreach ($font in $sources) {
  $file = Join-Path $PSScriptRoot ('fonts/'+$font.Name)
  Invoke-WebRequest -Uri $font.Url -OutFile $file -TimeoutSec 180 -MaximumRetryCount 3 -RetryIntervalSec 2
  if ((& git hash-object -- $file).Trim() -ne $font.Blob) { throw "Font hash mismatch: $file" }
}
foreach ($name in @('Pretendard-LICENSE.txt','Noto-Symbols-OFL.txt')) {
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot ('../deckforge-editor/fonts/'+$name)) -Destination (Join-Path $PSScriptRoot ('fonts/'+$name)) -Force
}
Write-Host 'TOUCH_ASSETS_OK: independent ICO and verified licensed fonts'

# Compile a small x64 helper at build time only; no runtime PowerShell or compiler.
$csc = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
if (!(Test-Path -LiteralPath $csc -PathType Leaf)) { throw 'Windows C# compiler unavailable' }
& $csc /nologo /target:exe /platform:x64 /optimize+ /out:build/touch-window-style.exe window-style.cs
if ($LASTEXITCODE -ne 0 -or !(Test-Path 'build/touch-window-style.exe' -PathType Leaf)) { throw 'Touch window helper compilation failed' }
