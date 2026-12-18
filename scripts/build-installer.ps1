param(
  [string]$AppDir = '',
  [string]$OutFile = '',
  [string]$PublishUpdatesDir = ''
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$package = Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$version = [string]$package.version
$releaseRoot = Join-Path $projectRoot 'release'
if (-not $AppDir) {
  $AppDir = Join-Path $releaseRoot '肥鱼小说平台-win32-x64'
}
if (-not $OutFile) {
  $OutFile = Join-Path (Join-Path $releaseRoot 'dist') ("FeiyuNovelPlatform-Setup-$version.exe")
}
if (-not (Test-Path -LiteralPath (Join-Path $AppDir '肥鱼小说平台.exe'))) {
  throw "找不到应用目录：$AppDir"
}

$stage = Join-Path $env:TEMP ('FeiyuInstaller-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $stage | Out-Null
try {
  Write-Host '正在压缩应用文件…'
  $zipPath = Join-Path $stage 'app.zip'
  Compress-Archive -Path (Join-Path $AppDir '*') -DestinationPath $zipPath -CompressionLevel Optimal -Force
  Copy-Item -LiteralPath (Join-Path $projectRoot 'installer\install.ps1') -Destination (Join-Path $stage 'install.ps1') -Force
  Copy-Item -LiteralPath (Join-Path $projectRoot 'installer\launch.vbs') -Destination (Join-Path $stage 'launch.vbs') -Force
  Copy-Item -LiteralPath (Join-Path $projectRoot 'assets\icon.png') -Destination (Join-Path $stage 'app.png') -Force
  Copy-Item -LiteralPath (Join-Path $projectRoot 'assets\icon.ico') -Destination (Join-Path $stage 'app.ico') -Force
  [System.IO.File]::WriteAllText((Join-Path $stage 'version.txt'), "$version`r`n", [System.Text.Encoding]::ASCII)

  $outDir = Split-Path -Parent $OutFile
  New-Item -ItemType Directory -Force -Path $outDir | Out-Null
  if (Test-Path -LiteralPath $OutFile) { Remove-Item -LiteralPath $OutFile -Force }
  $sedPath = Join-Path $stage 'installer.sed'
  $stageForSed = (Resolve-Path -LiteralPath $stage).Path
  if (-not $stageForSed.EndsWith('\')) { $stageForSed += '\' }
  $sed = @"
[Version]
Class=IEXPRESS
SEDVersion=3
[Options]
PackagePurpose=InstallApp
ShowInstallProgramWindow=0
HideExtractAnimation=1
UseLongFileName=1
InsideCompressed=0
CAB_FixedSize=0
CAB_ResvCodeSigning=0
RebootMode=N
InstallPrompt=%InstallPrompt%
DisplayLicense=%DisplayLicense%
FinishMessage=%FinishMessage%
TargetName=%TargetName%
FriendlyName=%FriendlyName%
AppLaunched=%AppLaunched%
PostInstallCmd=%PostInstallCmd%
AdminQuotaPolicy=%AdminQuotaPolicy%
SourceFiles=SourceFiles
[Strings]
TargetName=$OutFile
FriendlyName=Feiyu Novel Platform Installer
AppLaunched=wscript.exe //Nologo launch.vbs
PostInstallCmd=<None>
AdminQuotaPolicy=
InstallPrompt=
DisplayLicense=
FinishMessage=
FILE0="app.zip"
FILE1="install.ps1"
FILE2="launch.vbs"
FILE3="version.txt"
FILE4="app.png"
FILE5="app.ico"
[SourceFiles]
SourceFiles0=$stageForSed
[SourceFiles0]
%FILE0%=
%FILE1%=
%FILE2%=
%FILE3%=
%FILE4%=
%FILE5%=
"@
  [System.IO.File]::WriteAllText($sedPath, $sed, [System.Text.Encoding]::ASCII)
  Write-Host '正在生成安装程序…'
  $proc = Start-Process -FilePath 'iexpress.exe' -ArgumentList @('/N', '/Q', $sedPath) -Wait -PassThru -WindowStyle Hidden
  if ($proc.ExitCode -ne 0) { throw "IExpress 返回错误码 $($proc.ExitCode)" }
  if (-not (Test-Path -LiteralPath $OutFile)) { throw "安装程序没有生成：$OutFile" }

  # 复制一份中文文件名版本，方便发送给用户；更新清单使用 ASCII 文件名。
  $friendlyName = "肥鱼小说平台-安装程序-$version.exe"
  $friendlyPath = Join-Path $outDir $friendlyName
  Copy-Item -LiteralPath $OutFile -Destination $friendlyPath -Force

  $result = [ordered]@{
    ok = $true
    version = $version
    installer = $friendlyPath
    installerAscii = $OutFile
    sizeBytes = (Get-Item -LiteralPath $OutFile).Length
    sha256 = (Get-FileHash -LiteralPath $OutFile -Algorithm SHA256).Hash.ToLowerInvariant()
  }

  if ($PublishUpdatesDir) {
    New-Item -ItemType Directory -Force -Path $PublishUpdatesDir | Out-Null
    $publishedName = "FeiyuNovelPlatform-Setup-$version.exe"
    $publishedPath = Join-Path $PublishUpdatesDir $publishedName
    Copy-Item -LiteralPath $OutFile -Destination $publishedPath -Force
    $friendlyPublished = Join-Path $PublishUpdatesDir $friendlyName
    Copy-Item -LiteralPath $OutFile -Destination $friendlyPublished -Force
    $manifest = [ordered]@{
      version = $version
      installer = $publishedName
      sha256 = $result.sha256
      notes = "肥鱼小说平台 v$version"
      publishedAt = (Get-Date).ToString('o')
    }
    $manifestPath = Join-Path $PublishUpdatesDir 'manifest.json'
    $manifestJson = ($manifest | ConvertTo-Json -Depth 4)
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($manifestPath, $manifestJson + "`r`n", $utf8NoBom)
    $result.manifest = $manifestPath
    $result.publishedInstaller = $friendlyPublished
    $result.publishedAscii = $publishedPath
  }
  $result | ConvertTo-Json -Depth 4
} finally {
  if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue }
}
