# Generate app icons: assets/icon.png (256px) and assets/icon.ico (multi-size PNG-compressed ICO)
param(
  [string]$OutDir = (Join-Path $PSScriptRoot '..\assets')
)

Add-Type -AssemblyName System.Drawing
$outDirFull = [System.IO.Path]::GetFullPath($OutDir)
New-Item -ItemType Directory -Force -Path $outDirFull | Out-Null

function New-RoundedRectPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

$size = 256
$bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.Clear([System.Drawing.Color]::Transparent)

# Deep-sea rounded background
$bgPath = New-RoundedRectPath 8 8 240 240 58
$bgRect = New-Object System.Drawing.RectangleF(8, 8, 240, 240)
$bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  $bgRect,
  [System.Drawing.Color]::FromArgb(255, 42, 88, 106),
  [System.Drawing.Color]::FromArgb(255, 9, 26, 36),
  50
)
$g.FillPath($bgBrush, $bgPath)
$borderPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(95, 246, 223, 170), 3)
$g.DrawPath($borderPen, $bgPath)

# Soft inner glow at top-left
$glowPath = New-Object System.Drawing.Drawing2D.GraphicsPath
$glowPath.AddEllipse(22, 12, 150, 150)
$glowBrush = New-Object System.Drawing.Drawing2D.PathGradientBrush($glowPath)
$glowBrush.CenterColor = [System.Drawing.Color]::FromArgb(64, 122, 190, 200)
$glowBrush.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 122, 190, 200))
$g.FillPath($glowBrush, $glowPath)

# Tail (behind body)
$tailBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  (New-Object System.Drawing.RectangleF(178, 86, 64, 80)),
  [System.Drawing.Color]::FromArgb(255, 240, 197, 111),
  [System.Drawing.Color]::FromArgb(255, 178, 121, 45),
  60
)
$tailPoints = @(
  (New-Object System.Drawing.PointF(182, 128)),
  (New-Object System.Drawing.PointF(232, 90)),
  (New-Object System.Drawing.PointF(222, 128)),
  (New-Object System.Drawing.PointF(232, 166))
)
$g.FillPolygon($tailBrush, $tailPoints)

# Dorsal fin
$finBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 214, 163, 76))
$finPoints = @(
  (New-Object System.Drawing.PointF(112, 92)),
  (New-Object System.Drawing.PointF(140, 56)),
  (New-Object System.Drawing.PointF(164, 92))
)
$g.FillPolygon($finBrush, $finPoints)

# Fish body (facing left)
$bodyPath = New-Object System.Drawing.Drawing2D.GraphicsPath
$bodyPath.AddBezier(48, 128, 64, 84, 118, 68, 164, 92)
$bodyPath.AddBezier(164, 92, 186, 103, 200, 121, 206, 128)
$bodyPath.AddBezier(206, 128, 200, 135, 186, 153, 164, 164)
$bodyPath.AddBezier(164, 164, 118, 188, 64, 172, 48, 128)
$bodyPath.CloseFigure()
$bodyRect = New-Object System.Drawing.RectangleF(48, 70, 160, 116)
$bodyBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  $bodyRect,
  [System.Drawing.Color]::FromArgb(255, 249, 226, 164),
  [System.Drawing.Color]::FromArgb(255, 205, 150, 65),
  70
)
$g.FillPath($bodyBrush, $bodyPath)
$bodyPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(50, 22, 16, 8), 2)
$g.DrawPath($bodyPen, $bodyPath)

# Eye
$eyeBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 24, 42, 52))
$g.FillEllipse($eyeBrush, 86, 108, 18, 18)
$eyeLight = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(235, 255, 246, 220))
$g.FillEllipse($eyeLight, 89, 111, 6, 6)

# Smile / gill hint
$gillPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(130, 92, 60, 20), 4)
$gillPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
$gillPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
$g.DrawArc($gillPen, 106, 118, 34, 34, 300, 110)

# Bubbles
$bubbleBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(190, 250, 232, 187))
$g.FillEllipse($bubbleBrush, 62, 58, 12, 12)
$g.FillEllipse($bubbleBrush, 40, 40, 7, 7)
$g.FillEllipse($bubbleBrush, 82, 32, 9, 9)
$g.FillEllipse($bubbleBrush, 104, 42, 5, 5)

$pngPath = Join-Path $outDirFull 'icon.png'
$bmp.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)

# Multi-size ICO (PNG compressed)
$sizes = @(256, 128, 64, 48, 32, 16)
$pngBytes = New-Object 'System.Collections.Generic.List[byte[]]'
foreach ($s in $sizes) {
  $resized = New-Object System.Drawing.Bitmap($s, $s, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g2 = [System.Drawing.Graphics]::FromImage($resized)
  $g2.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g2.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g2.Clear([System.Drawing.Color]::Transparent)
  $g2.DrawImage($bmp, 0, 0, $s, $s)
  $ms = New-Object System.IO.MemoryStream
  $resized.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $pngBytes.Add($ms.ToArray())
  $g2.Dispose()
  $resized.Dispose()
  $ms.Dispose()
}

$icoPath = Join-Path $outDirFull 'icon.ico'
$fs = [System.IO.File]::Open($icoPath, [System.IO.FileMode]::Create)
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([uint16]0)
$bw.Write([uint16]1)
$bw.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $s = $sizes[$i]
  $data = $pngBytes[$i]
  $dim = if ($s -ge 256) { 0 } else { $s }
  $bw.Write([byte]$dim)
  $bw.Write([byte]$dim)
  $bw.Write([byte]0)
  $bw.Write([byte]0)
  $bw.Write([uint16]1)
  $bw.Write([uint16]32)
  $bw.Write([uint32]$data.Length)
  $bw.Write([uint32]$offset)
  $offset += $data.Length
}
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $bw.Write($pngBytes[$i])
}
$bw.Flush()
$bw.Dispose()
$fs.Dispose()

$g.Dispose()
$bmp.Dispose()
Write-Host "Generated: $pngPath"
Write-Host "Generated: $icoPath"
