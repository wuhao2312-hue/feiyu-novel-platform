$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$silent = ($env:FEIYU_SILENT -eq '1')
$logDir = Join-Path $env:LOCALAPPDATA 'FeiyuNovelPlatform'
$logFile = Join-Path $logDir 'install.log'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
try { [System.Windows.Forms.Application]::EnableVisualStyles() } catch {}

$uiFontFamily = 'Microsoft YaHei UI'
$uiColors = @{
  Bg = [System.Drawing.Color]::FromArgb(12, 14, 18)
  Panel = [System.Drawing.Color]::FromArgb(21, 26, 34)
  Panel2 = [System.Drawing.Color]::FromArgb(26, 32, 42)
  Panel3 = [System.Drawing.Color]::FromArgb(32, 39, 54)
  Border = [System.Drawing.Color]::FromArgb(40, 48, 63)
  BorderSoft = [System.Drawing.Color]::FromArgb(29, 36, 48)
  Text = [System.Drawing.Color]::FromArgb(237, 232, 221)
  Text2 = [System.Drawing.Color]::FromArgb(196, 191, 178)
  Muted = [System.Drawing.Color]::FromArgb(133, 142, 158)
  Faint = [System.Drawing.Color]::FromArgb(95, 104, 119)
  Accent = [System.Drawing.Color]::FromArgb(227, 184, 102)
  AccentStrong = [System.Drawing.Color]::FromArgb(242, 208, 143)
  AccentInk = [System.Drawing.Color]::FromArgb(28, 21, 8)
  Green = [System.Drawing.Color]::FromArgb(140, 199, 167)
  Red = [System.Drawing.Color]::FromArgb(234, 146, 137)
}
$iconFilePath = Join-Path $scriptDir 'app.ico'
$imageFilePath = Join-Path $scriptDir 'app.png'

function Write-Log {
  param([string]$Message)
  try {
    Add-Content -LiteralPath $logFile -Value ("[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message) -Encoding UTF8
  } catch {}
}

function New-UiFont {
  param([double]$Size = 9.5, [switch]$Bold)
  $style = if ($Bold) { [System.Drawing.FontStyle]::Bold } else { [System.Drawing.FontStyle]::Regular }
  return [System.Drawing.Font]::new($uiFontFamily, [single]$Size, $style)
}

function Set-FormIcon {
  param($Form)
  if (Test-Path -LiteralPath $iconFilePath) {
    try { $Form.Icon = New-Object System.Drawing.Icon -ArgumentList $iconFilePath } catch {}
  }
}

function Get-UiImage {
  if (Test-Path -LiteralPath $imageFilePath) {
    try { return [System.Drawing.Image]::FromFile($imageFilePath) } catch {}
  }
  return $null
}

function New-FlatButton {
  param([string]$Text, [bool]$Primary = $false, [int]$Width = 110, [int]$Height = 36)
  $button = New-Object System.Windows.Forms.Button
  $button.Text = $Text
  $button.Width = $Width
  $button.Height = $Height
  $button.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
  $button.FlatAppearance.BorderSize = 1
  $button.FlatAppearance.BorderColor = if ($Primary) { $uiColors.Accent } else { $uiColors.Border }
  if ($Primary) {
    $button.BackColor = $uiColors.Accent
    $button.ForeColor = $uiColors.AccentInk
    $button.FlatAppearance.MouseOverBackColor = $uiColors.AccentStrong
    $button.Font = New-UiFont -Size 9.5 -Bold
  } else {
    $button.BackColor = $uiColors.Panel2
    $button.ForeColor = $uiColors.Text
    $button.FlatAppearance.MouseOverBackColor = $uiColors.Panel3
    $button.Font = New-UiFont -Size 9.5
  }
  $button.UseVisualStyleBackColor = $false
  $button.Cursor = [System.Windows.Forms.Cursors]::Hand
  return $button
}

function Resolve-InstallTargetPath {
  param([string]$PathText)
  if ([string]::IsNullOrWhiteSpace($PathText)) { throw '请输入安装位置。' }
  $full = $PathText.Trim()
  try { $full = [System.IO.Path]::GetFullPath($full) } catch { throw '安装路径格式不正确。' }
  $root = [System.IO.Path]::GetPathRoot($full)
  if ([string]::IsNullOrWhiteSpace($root) -or $full -eq $root) {
    throw '不能直接安装到磁盘根目录，请选择子文件夹。'
  }
  $full = $full -replace '[\\/]+$', ''
  if (Test-Path -LiteralPath $full -PathType Leaf) {
    throw '安装位置是一个文件，请选择文件夹。'
  }
  if (Test-Path -LiteralPath $full) {
    $isExisting = Test-Path -LiteralPath (Join-Path $full '肥鱼小说平台.exe')
    if (-not $isExisting) {
      $items = @(Get-ChildItem -LiteralPath $full -Force -ErrorAction SilentlyContinue)
      if ($items.Count -gt 0) {
        throw '所选文件夹不是空文件夹，也不是肥鱼小说平台的安装目录。请选择空文件夹或新文件夹。'
      }
    }
  }
  return $full
}

function Show-AppDialog {
  param(
    [string]$Title = '肥鱼小说平台',
    [string]$Message = '',
    [ValidateSet('Info', 'Success', 'Error', 'Question')][string]$Kind = 'Info',
    [string[]]$Buttons = @('确定')
  )
  if (-not $Buttons -or $Buttons.Count -eq 0) { $Buttons = @('确定') }
  $form = New-Object System.Windows.Forms.Form
  $form.Text = $Title
  $form.ClientSize = New-Object System.Drawing.Size(560, 280)
  $form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
  $form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedDialog
  $form.MaximizeBox = $false
  $form.MinimizeBox = $false
  $form.ControlBox = $false
  $form.ShowInTaskbar = $false
  $form.TopMost = $true
  $form.BackColor = $uiColors.Bg
  $form.ForeColor = $uiColors.Text
  $form.Font = New-UiFont -Size 9.5
  Set-FormIcon -Form $form

  $symbol = switch ($Kind) {
    'Success' { '✓' }
    'Error' { '✕' }
    'Question' { '?' }
    default { 'i' }
  }
  $symbolColor = switch ($Kind) {
    'Success' { $uiColors.Green }
    'Error' { $uiColors.Red }
    default { $uiColors.Accent }
  }
  $symbolLabel = New-Object System.Windows.Forms.Label
  $symbolLabel.Text = $symbol
  $symbolLabel.Font = [System.Drawing.Font]::new('Segoe UI Symbol', [single]28, [System.Drawing.FontStyle]::Bold)
  $symbolLabel.ForeColor = $symbolColor
  $symbolLabel.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
  $symbolLabel.Location = New-Object System.Drawing.Point(24, 26)
  $symbolLabel.Size = New-Object System.Drawing.Size(56, 56)
  $symbolLabel.BackColor = [System.Drawing.Color]::Transparent

  $titleLabel = New-Object System.Windows.Forms.Label
  $titleLabel.Text = $Title
  $titleLabel.Font = New-UiFont -Size 14 -Bold
  $titleLabel.ForeColor = $uiColors.Text
  $titleLabel.BackColor = [System.Drawing.Color]::Transparent
  $titleLabel.Location = New-Object System.Drawing.Point(98, 22)
  $titleLabel.Size = New-Object System.Drawing.Size(438, 34)

  $messageLabel = New-Object System.Windows.Forms.Label
  $messageLabel.Text = $Message
  $messageLabel.Font = New-UiFont -Size 9.5
  $messageLabel.ForeColor = $uiColors.Text2
  $messageLabel.BackColor = [System.Drawing.Color]::Transparent
  $messageLabel.Location = New-Object System.Drawing.Point(98, 66)
  $messageLabel.Size = New-Object System.Drawing.Size(438, 140)
  $messageLabel.AutoSize = $false

  $form.Controls.AddRange(@($symbolLabel, $titleLabel, $messageLabel))

  $buttonObjects = @()
  $buttonWidth = 110
  $buttonHeight = 36
  $gap = 10
  for ($i = 0; $i -lt $Buttons.Count; $i++) {
    $primary = ($i -eq ($Buttons.Count - 1))
    $button = New-FlatButton -Text $Buttons[$i] -Primary $primary -Width $buttonWidth -Height $buttonHeight
    $button.Tag = $i
    $button.Add_Click({
      param($sender, $eventArgs)
      $form.Tag = [int]$sender.Tag
      $form.Close()
    })
    $buttonObjects += $button
  }
  $totalWidth = $Buttons.Count * $buttonWidth + ($Buttons.Count - 1) * $gap
  $startX = 560 - 24 - $totalWidth
  for ($i = 0; $i -lt $buttonObjects.Count; $i++) {
    $buttonObjects[$i].Location = New-Object System.Drawing.Point(($startX + $i * ($buttonWidth + $gap)), 224)
    $form.Controls.Add($buttonObjects[$i])
  }
  $form.AcceptButton = $buttonObjects[$buttonObjects.Count - 1]
  $form.ShowDialog() | Out-Null
  if ($form.Tag -is [int]) { return [int]$form.Tag }
  return 0
}

function Show-InstallLocationWindow {
  param([string]$DefaultPath, [string]$Version)
  $form = New-Object System.Windows.Forms.Form
  $form.Text = "肥鱼小说平台 v$Version 安装"
  $form.ClientSize = New-Object System.Drawing.Size(640, 420)
  $form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
  $form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedDialog
  $form.MaximizeBox = $false
  $form.MinimizeBox = $false
  $form.BackColor = $uiColors.Bg
  $form.ForeColor = $uiColors.Text
  $form.Font = New-UiFont -Size 9.5
  Set-FormIcon -Form $form

  $header = New-Object System.Windows.Forms.Panel
  $header.Location = New-Object System.Drawing.Point(0, 0)
  $header.Size = New-Object System.Drawing.Size(640, 118)
  $header.BackColor = $uiColors.Panel

  $iconPicture = New-Object System.Windows.Forms.PictureBox
  $iconPicture.Location = New-Object System.Drawing.Point(24, 23)
  $iconPicture.Size = New-Object System.Drawing.Size(70, 70)
  $iconPicture.SizeMode = [System.Windows.Forms.PictureBoxSizeMode]::Zoom
  $iconPicture.BackColor = $uiColors.Panel
  $uiImage = Get-UiImage
  if ($uiImage) { $iconPicture.Image = $uiImage }

  $titleLabel = New-Object System.Windows.Forms.Label
  $titleLabel.Text = '肥鱼小说平台'
  $titleLabel.Font = New-UiFont -Size 23 -Bold
  $titleLabel.ForeColor = $uiColors.Text
  $titleLabel.BackColor = [System.Drawing.Color]::Transparent
  $titleLabel.Location = New-Object System.Drawing.Point(112, 19)
  $titleLabel.Size = New-Object System.Drawing.Size(400, 42)

  $subtitleLabel = New-Object System.Windows.Forms.Label
  $subtitleLabel.Text = 'AI 小说创作 · 文风学习 · 短剧剧本'
  $subtitleLabel.Font = New-UiFont -Size 9.5
  $subtitleLabel.ForeColor = $uiColors.Muted
  $subtitleLabel.BackColor = [System.Drawing.Color]::Transparent
  $subtitleLabel.Location = New-Object System.Drawing.Point(114, 64)
  $subtitleLabel.Size = New-Object System.Drawing.Size(400, 24)

  $versionLabel = New-Object System.Windows.Forms.Label
  $versionLabel.Text = "v$Version"
  $versionLabel.Font = New-UiFont -Size 9.5 -Bold
  $versionLabel.ForeColor = $uiColors.Accent
  $versionLabel.BackColor = [System.Drawing.Color]::Transparent
  $versionLabel.TextAlign = [System.Drawing.ContentAlignment]::MiddleRight
  $versionLabel.Location = New-Object System.Drawing.Point(524, 28)
  $versionLabel.Size = New-Object System.Drawing.Size(90, 24)

  $accentLine = New-Object System.Windows.Forms.Panel
  $accentLine.Location = New-Object System.Drawing.Point(0, 116)
  $accentLine.Size = New-Object System.Drawing.Size(640, 2)
  $accentLine.BackColor = $uiColors.Accent

  $header.Controls.AddRange(@($iconPicture, $titleLabel, $subtitleLabel, $versionLabel, $accentLine))
  $form.Controls.Add($header)

  $locationLabel = New-Object System.Windows.Forms.Label
  $locationLabel.Text = '安装位置'
  $locationLabel.Font = New-UiFont -Size 9.5 -Bold
  $locationLabel.ForeColor = $uiColors.Accent
  $locationLabel.BackColor = [System.Drawing.Color]::Transparent
  $locationLabel.Location = New-Object System.Drawing.Point(28, 140)
  $locationLabel.Size = New-Object System.Drawing.Size(200, 24)

  $pathTextBox = New-Object System.Windows.Forms.TextBox
  $pathTextBox.Text = $DefaultPath
  $pathTextBox.Location = New-Object System.Drawing.Point(28, 166)
  $pathTextBox.Size = New-Object System.Drawing.Size(482, 32)
  $pathTextBox.Font = New-UiFont -Size 10
  $pathTextBox.BackColor = $uiColors.Panel
  $pathTextBox.ForeColor = $uiColors.Text
  $pathTextBox.BorderStyle = [System.Windows.Forms.BorderStyle]::FixedSingle

  $browseButton = New-FlatButton -Text '浏览…' -Width 94 -Height 34
  $browseButton.Location = New-Object System.Drawing.Point(518, 165)
  $browseButton.Add_Click({
    $fb = New-Object System.Windows.Forms.FolderBrowserDialog
    $fb.Description = '选择肥鱼小说平台的安装文件夹（可新建文件夹）'
    $fb.ShowNewFolderButton = $true
    $candidate = $pathTextBox.Text.Trim()
    while ($candidate -and -not (Test-Path -LiteralPath $candidate)) { $candidate = Split-Path -Parent $candidate }
    if ($candidate) { $fb.SelectedPath = $candidate }
    if ($fb.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
      $pathTextBox.Text = $fb.SelectedPath
      $errorLabel.Text = ''
    }
  })

  $hintLabel = New-Object System.Windows.Forms.Label
  $hintLabel.Text = "请选择空文件夹、新文件夹，或已有的肥鱼小说平台安装目录。`r`n作品数据和 AI 设置会保留，不会因安装或更新丢失。"
  $hintLabel.Font = New-UiFont -Size 8.5
  $hintLabel.ForeColor = $uiColors.Muted
  $hintLabel.BackColor = [System.Drawing.Color]::Transparent
  $hintLabel.Location = New-Object System.Drawing.Point(28, 206)
  $hintLabel.Size = New-Object System.Drawing.Size(584, 40)

  $errorLabel = New-Object System.Windows.Forms.Label
  $errorLabel.Text = ''
  $errorLabel.Font = New-UiFont -Size 8.5
  $errorLabel.ForeColor = $uiColors.Red
  $errorLabel.BackColor = [System.Drawing.Color]::Transparent
  $errorLabel.Location = New-Object System.Drawing.Point(28, 250)
  $errorLabel.Size = New-Object System.Drawing.Size(584, 42)

  $footerLine = New-Object System.Windows.Forms.Panel
  $footerLine.Location = New-Object System.Drawing.Point(28, 310)
  $footerLine.Size = New-Object System.Drawing.Size(584, 1)
  $footerLine.BackColor = $uiColors.BorderSoft

  $noteLabel = New-Object System.Windows.Forms.Label
  $noteLabel.Text = '安装完成后会创建桌面和开始菜单快捷方式。'
  $noteLabel.Font = New-UiFont -Size 8
  $noteLabel.ForeColor = $uiColors.Faint
  $noteLabel.BackColor = [System.Drawing.Color]::Transparent
  $noteLabel.Location = New-Object System.Drawing.Point(28, 326)
  $noteLabel.Size = New-Object System.Drawing.Size(584, 22)

  $cancelButton = New-FlatButton -Text '取消' -Width 102 -Height 38
  $cancelButton.Location = New-Object System.Drawing.Point(398, 354)
  $cancelButton.DialogResult = [System.Windows.Forms.DialogResult]::Cancel

  $startButton = New-FlatButton -Text '开始安装' -Primary $true -Width 102 -Height 38
  $startButton.Location = New-Object System.Drawing.Point(510, 354)
  $startButton.Add_Click({
    try {
      $resolved = Resolve-InstallTargetPath -PathText $pathTextBox.Text
      $form.Tag = $resolved
      $form.DialogResult = [System.Windows.Forms.DialogResult]::OK
      $form.Close()
    } catch {
      $errorLabel.Text = $_.Exception.Message
    }
  })

  $pathTextBox.Add_TextChanged({ $errorLabel.Text = '' })

  $form.Controls.AddRange(@($locationLabel, $pathTextBox, $browseButton, $hintLabel, $errorLabel, $footerLine, $noteLabel, $cancelButton, $startButton))
  $form.AcceptButton = $startButton
  $form.CancelButton = $cancelButton
  $form.Add_Shown({
    $pathTextBox.Focus()
    $pathTextBox.SelectAll()
  })
  if ($form.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { return '' }
  if ($form.Tag) { return [string]$form.Tag }
  return ''
}

function Show-InstallProgressWindow {
  param([string]$Version)
  $form = New-Object System.Windows.Forms.Form
  $form.Text = "正在安装肥鱼小说平台 v$Version"
  $form.ClientSize = New-Object System.Drawing.Size(540, 220)
  $form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
  $form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedDialog
  $form.MaximizeBox = $false
  $form.MinimizeBox = $false
  $form.ControlBox = $false
  $form.TopMost = $true
  $form.BackColor = $uiColors.Bg
  $form.ForeColor = $uiColors.Text
  $form.Font = New-UiFont -Size 9.5
  Set-FormIcon -Form $form

  $iconPicture = New-Object System.Windows.Forms.PictureBox
  $iconPicture.Location = New-Object System.Drawing.Point(24, 20)
  $iconPicture.Size = New-Object System.Drawing.Size(52, 52)
  $iconPicture.SizeMode = [System.Windows.Forms.PictureBoxSizeMode]::Zoom
  $iconPicture.BackColor = $uiColors.Bg
  $uiImage = Get-UiImage
  if ($uiImage) { $iconPicture.Image = $uiImage }

  $titleLabel = New-Object System.Windows.Forms.Label
  $titleLabel.Text = "正在安装肥鱼小说平台 v$Version"
  $titleLabel.Font = New-UiFont -Size 14 -Bold
  $titleLabel.ForeColor = $uiColors.Text
  $titleLabel.BackColor = [System.Drawing.Color]::Transparent
  $titleLabel.Location = New-Object System.Drawing.Point(90, 21)
  $titleLabel.Size = New-Object System.Drawing.Size(420, 34)

  $subtitleLabel = New-Object System.Windows.Forms.Label
  $subtitleLabel.Text = '安装过程中请勿关闭窗口'
  $subtitleLabel.Font = New-UiFont -Size 8.5
  $subtitleLabel.ForeColor = $uiColors.Muted
  $subtitleLabel.BackColor = [System.Drawing.Color]::Transparent
  $subtitleLabel.Location = New-Object System.Drawing.Point(92, 52)
  $subtitleLabel.Size = New-Object System.Drawing.Size(420, 22)

  $statusLabel = New-Object System.Windows.Forms.Label
  $statusLabel.Name = 'InstallStatusLabel'
  $statusLabel.Text = '正在准备安装…'
  $statusLabel.Font = New-UiFont -Size 10 -Bold
  $statusLabel.ForeColor = $uiColors.Accent
  $statusLabel.BackColor = [System.Drawing.Color]::Transparent
  $statusLabel.Location = New-Object System.Drawing.Point(28, 94)
  $statusLabel.Size = New-Object System.Drawing.Size(484, 24)

  $detailLabel = New-Object System.Windows.Forms.Label
  $detailLabel.Name = 'InstallDetailLabel'
  $detailLabel.Text = '正在检查文件…'
  $detailLabel.Font = New-UiFont -Size 8.5
  $detailLabel.ForeColor = $uiColors.Muted
  $detailLabel.BackColor = [System.Drawing.Color]::Transparent
  $detailLabel.Location = New-Object System.Drawing.Point(28, 120)
  $detailLabel.Size = New-Object System.Drawing.Size(484, 22)

  $progressBar = New-Object System.Windows.Forms.ProgressBar
  $progressBar.Location = New-Object System.Drawing.Point(28, 154)
  $progressBar.Size = New-Object System.Drawing.Size(484, 10)
  $progressBar.Style = [System.Windows.Forms.ProgressBarStyle]::Marquee
  $progressBar.MarqueeAnimationSpeed = 30

  $footerLabel = New-Object System.Windows.Forms.Label
  $footerLabel.Text = '安装完成后会自动启动软件。'
  $footerLabel.Font = New-UiFont -Size 8
  $footerLabel.ForeColor = $uiColors.Faint
  $footerLabel.BackColor = [System.Drawing.Color]::Transparent
  $footerLabel.Location = New-Object System.Drawing.Point(28, 180)
  $footerLabel.Size = New-Object System.Drawing.Size(484, 22)

  $form.Controls.AddRange(@($iconPicture, $titleLabel, $subtitleLabel, $statusLabel, $detailLabel, $progressBar, $footerLabel))
  $form.Show()
  $form.Activate()
  [System.Windows.Forms.Application]::DoEvents()
  return $form
}

function Update-InstallProgress {
  param($Form, [string]$Status, [string]$Detail)
  if ($null -eq $Form -or $Form.IsDisposed) { return }
  $statusLabel = $Form.Controls.Find('InstallStatusLabel', $true) | Select-Object -First 1
  if ($statusLabel) { $statusLabel.Text = $Status }
  if ($PSBoundParameters.ContainsKey('Detail')) {
    $detailLabel = $Form.Controls.Find('InstallDetailLabel', $true) | Select-Object -First 1
    if ($detailLabel) { $detailLabel.Text = $Detail }
  }
  $Form.Refresh()
  [System.Windows.Forms.Application]::DoEvents()
}

function Get-AppProcesses {
  param([string]$ExePath)
  $target = [System.IO.Path]::GetFullPath($ExePath)
  Get-Process | Where-Object {
    if ($_.ProcessName -eq '肥鱼小说平台') { return $true }
    try { $_.Path -and ([System.IO.Path]::GetFullPath($_.Path) -ieq $target) } catch { $false }
  }
}

function Stop-App {
  param([string]$ExePath)
  $procs = @(Get-AppProcesses -ExePath $ExePath)
  if ($procs.Count -gt 0) {
    if (-not $silent) {
      $choice = Show-AppDialog -Title '关闭正在运行的程序' -Message "肥鱼小说平台正在运行。`n`n需要先关闭软件才能完成安装，是否继续？" -Kind 'Question' -Buttons @('取消', '关闭并继续')
      if ($choice -ne 1) { throw '__CANCELLED__' }
    }
    $procs | Stop-Process -Force -ErrorAction SilentlyContinue
    for ($i = 0; $i -lt 30; $i++) {
      Start-Sleep -Milliseconds 500
      if (@(Get-AppProcesses -ExePath $ExePath).Count -eq 0) { break }
    }
  }
}

$staging = ''
$progressForm = $null
try {
  $version = 'unknown'
  $versionFile = Join-Path $scriptDir 'version.txt'
  if (Test-Path -LiteralPath $versionFile) { $version = (Get-Content -LiteralPath $versionFile -Raw -Encoding UTF8).Trim() }

  $defaultTarget = Join-Path $env:LOCALAPPDATA 'Programs\FeiyuNovelPlatform\肥鱼小说平台-win32-x64'
  $targetAppDir = $env:FEIYU_INSTALL_DIR
  if ([string]::IsNullOrWhiteSpace($targetAppDir)) { $targetAppDir = $defaultTarget }
  $targetAppDir = [System.IO.Path]::GetFullPath($targetAppDir)

  if (-not $silent) {
    $chosenPath = Show-InstallLocationWindow -DefaultPath $targetAppDir -Version $version
    if ([string]::IsNullOrWhiteSpace($chosenPath)) { Write-Log '用户取消选择安装位置'; exit 0 }
    $targetAppDir = $chosenPath
  }
  $targetAppDir = Resolve-InstallTargetPath -PathText $targetAppDir

  Write-Log "开始安装 v$version -> $targetAppDir (silent=$silent)"
  $zipPath = Join-Path $scriptDir 'app.zip'
  if (-not (Test-Path -LiteralPath $zipPath)) { throw '安装包缺少 app.zip。' }
  $exePath = Join-Path $targetAppDir '肥鱼小说平台.exe'
  $staging = $targetAppDir + '.staging-' + [guid]::NewGuid().ToString('N')
  $backupDir = $targetAppDir + '.old-' + [guid]::NewGuid().ToString('N')

  Stop-App -ExePath $exePath

  if (-not $silent) {
    $progressForm = Show-InstallProgressWindow -Version $version
    Update-InstallProgress -Form $progressForm -Status '正在解压安装包…' -Detail '正在准备程序文件，请稍候。'
  }

  $parentDir = Split-Path -Parent $targetAppDir
  if ($parentDir -and -not (Test-Path -LiteralPath $parentDir)) {
    New-Item -ItemType Directory -Force -Path $parentDir | Out-Null
  }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [System.IO.Compression.ZipFile]::ExtractToDirectory($zipPath, $staging)
  if (-not (Test-Path -LiteralPath (Join-Path $staging '肥鱼小说平台.exe'))) { throw '安装包内容不完整，缺少主程序。' }

  if ($progressForm) { Update-InstallProgress -Form $progressForm -Status '正在替换程序文件…' -Detail '正在更新到目标安装位置。' }
  $oldMoved = $false
  if (Test-Path -LiteralPath $targetAppDir) {
    for ($i = 0; $i -lt 20; $i++) {
      try {
        if (Test-Path -LiteralPath $backupDir) { Remove-Item -LiteralPath $backupDir -Recurse -Force -ErrorAction SilentlyContinue }
        Move-Item -LiteralPath $targetAppDir -Destination $backupDir -Force -ErrorAction Stop
        $oldMoved = $true
        break
      } catch {
        if ($i -eq 19) { throw "无法替换旧程序文件：$($_.Exception.Message)" }
        Start-Sleep -Milliseconds 600
      }
    }
  }
  try {
    for ($i = 0; $i -lt 20; $i++) {
      try {
        Move-Item -LiteralPath $staging -Destination $targetAppDir -Force -ErrorAction Stop
        break
      } catch {
        if ($i -eq 19) { throw "无法写入新程序文件：$($_.Exception.Message)" }
        Start-Sleep -Milliseconds 600
      }
    }
  } catch {
    if ($oldMoved) {
      try { Move-Item -LiteralPath $backupDir -Destination $targetAppDir -Force -ErrorAction Stop } catch {}
    }
    throw
  }
  if ($oldMoved -and (Test-Path -LiteralPath $backupDir)) { Remove-Item -LiteralPath $backupDir -Recurse -Force -ErrorAction SilentlyContinue }
  if (-not (Test-Path -LiteralPath $exePath)) { throw "安装后没有找到主程序：$exePath" }

  if ($progressForm) { Update-InstallProgress -Form $progressForm -Status '正在创建快捷方式…' -Detail '正在创建桌面和开始菜单快捷方式。' }
  $desktop = [Environment]::GetFolderPath('Desktop')
  $startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
  $wsh = New-Object -ComObject WScript.Shell
  foreach ($dir in @($desktop, $startMenu)) {
    if (-not (Test-Path -LiteralPath $dir)) { continue }
    $lnk = Join-Path $dir '肥鱼小说平台.lnk'
    $shortcut = $wsh.CreateShortcut($lnk)
    $shortcut.TargetPath = $exePath
    $shortcut.WorkingDirectory = $targetAppDir
    $shortcut.IconLocation = "$exePath,0"
    $shortcut.Description = '肥鱼小说平台 - AI 小说创作、文风学习与短剧剧本'
    $shortcut.Save()
  }

  if ($progressForm) { Update-InstallProgress -Form $progressForm -Status '正在写入卸载信息…' -Detail '正在完成安装。' }
  $uninstallPath = Join-Path $targetAppDir 'uninstall.ps1'
  $appDirForScript = $targetAppDir.Replace("'", "''")
  $uninstallScript = @'
$ErrorActionPreference = 'SilentlyContinue'
$appDir = '__APP_DIR__'
$exePath = Join-Path $appDir '肥鱼小说平台.exe'
$silent = ($env:FEIYU_SILENT -eq '1')
if (-not $silent) {
  try {
    Add-Type -AssemblyName System.Windows.Forms
    $answer = [System.Windows.Forms.MessageBox]::Show("确定卸载肥鱼小说平台吗？`n`n作品、AI 设置和参考书库会保留，不会删除。", '卸载肥鱼小说平台', [System.Windows.Forms.MessageBoxButtons]::YesNo, [System.Windows.Forms.MessageBoxIcon]::Question)
    if ($answer -ne [System.Windows.Forms.DialogResult]::Yes) { exit 0 }
  } catch {}
}
Get-Process | Where-Object {
  try { $_.Path -and ([System.IO.Path]::GetFullPath($_.Path) -ieq [System.IO.Path]::GetFullPath($exePath)) } catch { $false }
} | Stop-Process -Force -ErrorAction SilentlyContinue
for ($i = 0; $i -lt 20; $i++) {
  Start-Sleep -Milliseconds 500
  $still = Get-Process | Where-Object {
    try { $_.Path -and ([System.IO.Path]::GetFullPath($_.Path) -ieq [System.IO.Path]::GetFullPath($exePath)) } catch { $false }
  }
  if (-not $still) { break }
}
Remove-Item -LiteralPath (Join-Path ([Environment]::GetFolderPath('Desktop')) '肥鱼小说平台.lnk') -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath (Join-Path (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs') '肥鱼小说平台.lnk') -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\FeiyuNovelPlatform' -Recurse -Force -ErrorAction SilentlyContinue
if (-not $silent) {
  try {
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show("肥鱼小说平台已卸载。`n`n作品与 AI 设置已保留。", '卸载完成', [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Information) | Out-Null
  } catch {}
}
Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', ('ping -n 3 127.0.0.1 >nul & rmdir /s /q "' + $appDir + '"') -WindowStyle Hidden
'@
  $uninstallScript = $uninstallScript.Replace('__APP_DIR__', $appDirForScript)
  Set-Content -LiteralPath $uninstallPath -Value $uninstallScript -Encoding UTF8

  $legacyRemoved = $false
  $legacyUninstallPath = Join-Path (Split-Path -Parent $targetAppDir) 'uninstall.ps1'
  if ($legacyUninstallPath -ne $uninstallPath -and (Test-Path -LiteralPath $legacyUninstallPath)) {
    try {
      $legacyContent = Get-Content -LiteralPath $legacyUninstallPath -Raw -Encoding UTF8
      if ($legacyContent -match '肥鱼小说平台已卸载') {
        Remove-Item -LiteralPath $legacyUninstallPath -Force -ErrorAction SilentlyContinue
        $legacyRemoved = $true
      }
    } catch {}
  }
  if ($legacyRemoved) {
    $legacyVersionPath = Join-Path (Split-Path -Parent $targetAppDir) 'version.txt'
    if (Test-Path -LiteralPath $legacyVersionPath) {
      try {
        $legacyVersion = (Get-Content -LiteralPath $legacyVersionPath -Raw -Encoding UTF8).Trim()
        if ($legacyVersion -match '^\d+(\.\d+){1,3}$') { Remove-Item -LiteralPath $legacyVersionPath -Force -ErrorAction SilentlyContinue }
      } catch {}
    }
  }

  $uninstallString = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + $uninstallPath + '"'
  $regPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\FeiyuNovelPlatform'
  New-Item -Path $regPath -Force | Out-Null
  Set-ItemProperty -Path $regPath -Name 'DisplayName' -Value '肥鱼小说平台'
  Set-ItemProperty -Path $regPath -Name 'DisplayVersion' -Value $version
  Set-ItemProperty -Path $regPath -Name 'Publisher' -Value 'FeiyuNovel'
  Set-ItemProperty -Path $regPath -Name 'InstallLocation' -Value $targetAppDir
  Set-ItemProperty -Path $regPath -Name 'DisplayIcon' -Value $exePath
  Set-ItemProperty -Path $regPath -Name 'UninstallString' -Value $uninstallString
  Set-ItemProperty -Path $regPath -Name 'NoModify' -Value 1 -Type DWord
  Set-ItemProperty -Path $regPath -Name 'NoRepair' -Value 1 -Type DWord
  Set-ItemProperty -Path $regPath -Name 'InstallDate' -Value (Get-Date -Format 'yyyyMMdd')

  if ($progressForm) {
    Update-InstallProgress -Form $progressForm -Status '安装完成' -Detail '即将启动软件。'
    Start-Sleep -Milliseconds 250
    $progressForm.Close()
    $progressForm = $null
    [System.Windows.Forms.Application]::DoEvents()
  }
  Write-Log "安装完成 v$version"

  if (-not $silent) {
    $successMessage = "肥鱼小说平台 v$version 已安装完成。`n`n安装位置：`n$targetAppDir`n`n桌面和开始菜单快捷方式已创建。`n点击「完成」后将启动软件。"
    Show-AppDialog -Title '安装完成' -Message $successMessage -Kind 'Success' -Buttons @('完成') | Out-Null
  }

  $launched = $false
  try {
    $createResult = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ('"' + $exePath + '"'); CurrentDirectory = $targetAppDir } -ErrorAction Stop
    if ($createResult -and $createResult.ReturnValue -eq 0) { $launched = $true }
  } catch {}
  if (-not $launched) {
    try { Start-Process -FilePath $exePath -WorkingDirectory $targetAppDir | Out-Null } catch {}
  }
  exit 0
} catch {
  if ($progressForm -and -not $progressForm.IsDisposed) { $progressForm.Close() }
  if ($_.Exception.Message -eq '__CANCELLED__') {
    Write-Log '用户取消安装。'
    exit 0
  }
  Write-Log "安装失败：$($_.Exception.Message)"
  if ($staging -and (Test-Path -LiteralPath $staging)) { Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue }
  try {
    Show-AppDialog -Title '安装失败' -Message "$($_.Exception.Message)`n`n日志：$logFile" -Kind 'Error' -Buttons @('确定') | Out-Null
  } catch {}
  exit 1
}
