param([string]$Destination = (Join-Path $PSScriptRoot 'dist'))
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
$compilerPath = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $compilerPath)) { $compilerPath = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path -LiteralPath $compilerPath)) { throw '.NET Framework 4.x compiler was not found.' }
$executablePath = Join-Path $Destination 'Мучной Хрущак.exe'
$compilerArgs = @('/nologo','/utf8output','/codepage:65001','/target:winexe','/platform:anycpu','/optimize+',('/out:'+$executablePath),'/reference:System.Web.Extensions.dll','/reference:System.Windows.Forms.dll','/reference:System.Security.dll','/reference:System.Core.dll','/reference:System.Xml.dll')
if (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'app.ico')) { $compilerArgs += '/win32icon:'+(Join-Path $PSScriptRoot 'app.ico') }
$compilerArgs += ('/resource:'+(Join-Path $PSScriptRoot 'catalog.json')+',catalog.json')
$compilerArgs += ('/resource:'+(Join-Path $PSScriptRoot 'seed.json')+',seed.json')
$compilerArgs += ('/resource:'+(Join-Path $PSScriptRoot 'research.txt')+',research.txt')
foreach ($resourceName in @('index.html','app.js','style.css','beetle.svg','news-parser.js','news-ui.js','discovery-sources.json')) { $compilerArgs += '/resource:'+(Join-Path $PSScriptRoot ('web\'+$resourceName))+','+$resourceName }
$compilerArgs += @((Join-Path $PSScriptRoot 'App.cs'),(Join-Path $PSScriptRoot 'SelfTest.cs'),(Join-Path $PSScriptRoot 'News.cs'))
& $compilerPath @compilerArgs
if ($LASTEXITCODE -ne 0) { throw 'Compilation failed.' }
Write-Output $executablePath
