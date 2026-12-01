param(
 [string]$Jdk = $env:JAVA_HOME,
 [string]$AndroidSdk = $env:ANDROID_SDK_ROOT,
 [string]$AndroidJar,
 [string]$BuildTools,
 [Parameter(Mandatory=$true)][string]$SigningKey,
 [Parameter(Mandatory=$true)][string]$SigningPasswordFile,
 [string]$SigningKeyAlias = 'khrushchak-mobile',
 [string]$Destination = (Join-Path $PSScriptRoot 'dist')
)
$ErrorActionPreference='Stop'
function Run-Checked([string]$Executable,[string[]]$Arguments) { & $Executable @Arguments; if($LASTEXITCODE -ne 0){throw ('Build command failed: '+[IO.Path]::GetFileName($Executable))} }
if (-not $AndroidSdk) { $AndroidSdk=$env:ANDROID_HOME }
if (-not $Jdk) { $javacCommand=Get-Command javac.exe -ErrorAction SilentlyContinue; if($javacCommand){$Jdk=Split-Path (Split-Path $javacCommand.Source -Parent) -Parent} }
if (-not $Jdk) { throw 'Set JAVA_HOME or pass -Jdk with a JDK containing javac.exe and java.exe.' }
if (-not $AndroidJar) { if(-not $AndroidSdk){throw 'Set ANDROID_SDK_ROOT or pass -AndroidJar and -BuildTools.'};$AndroidJar=Join-Path $AndroidSdk 'platforms\android-35\android.jar' }
if (-not $BuildTools) { if(-not $AndroidSdk){throw 'Set ANDROID_SDK_ROOT or pass -BuildTools.'};$BuildTools=Join-Path $AndroidSdk 'build-tools\35.0.0' }
foreach($requiredPath in @((Join-Path $Jdk 'bin\java.exe'),(Join-Path $Jdk 'bin\javac.exe'),$AndroidJar,(Join-Path $BuildTools 'aapt2.exe'),(Join-Path $BuildTools 'zipalign.exe'),(Join-Path $BuildTools 'lib\d8.jar'),(Join-Path $BuildTools 'lib\apksigner.jar'),$SigningKey,$SigningPasswordFile)) {
 if(-not (Test-Path -LiteralPath $requiredPath -PathType Leaf)){throw ('Required file not found: '+$requiredPath)}
}
$buildDir=Join-Path $PSScriptRoot 'build'
$classDir=Join-Path $buildDir 'classes'
$dexDir=Join-Path $buildDir 'dex'
New-Item -ItemType Directory -Force -Path $buildDir,$classDir,$dexDir,$Destination | Out-Null
$AndroidJar=[IO.Path]::GetFullPath($AndroidJar)
$BuildTools=[IO.Path]::GetFullPath($BuildTools)
Run-Checked (Join-Path $BuildTools 'aapt2.exe') @('compile','--dir',(Join-Path $PSScriptRoot 'res'),'-o',(Join-Path $buildDir 'resources.zip'))
Run-Checked (Join-Path $BuildTools 'aapt2.exe') @('link','-I',$AndroidJar,'--manifest',(Join-Path $PSScriptRoot 'AndroidManifest.xml'),'--min-sdk-version','26','--target-sdk-version','35','-A',(Join-Path $PSScriptRoot 'assets'),'-o',(Join-Path $buildDir 'unsigned.apk'),(Join-Path $buildDir 'resources.zip'))
$javaSources=@(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'src') -Filter '*.java' -Recurse | ForEach-Object {$_.FullName})
Run-Checked (Join-Path $Jdk 'bin\javac.exe') (@('-encoding','UTF-8','-source','8','-target','8','-Xlint:-options','-bootclasspath',$AndroidJar,'-classpath',$AndroidJar,'-d',$classDir)+$javaSources)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$classArchive=Join-Path $buildDir 'classes.jar'
if(Test-Path -LiteralPath $classArchive){Remove-Item -LiteralPath $classArchive}
[IO.Compression.ZipFile]::CreateFromDirectory($classDir,$classArchive,[IO.Compression.CompressionLevel]::Optimal,$false)
Run-Checked (Join-Path $Jdk 'bin\java.exe') @('-cp',(Join-Path $BuildTools 'lib\d8.jar'),'com.android.tools.r8.D8','--min-api','26','--lib',$AndroidJar,'--output',$dexDir,(Join-Path $buildDir 'classes.jar'))
$unsigned=Join-Path $buildDir 'unsigned.apk'
Add-Type -AssemblyName System.IO.Compression
$apkStream=[IO.File]::Open($unsigned,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite)
$apkZip=[IO.Compression.ZipArchive]::new($apkStream,[IO.Compression.ZipArchiveMode]::Update)
try { $dexFile=Join-Path $dexDir 'classes.dex'; $entry=$apkZip.CreateEntry('classes.dex',[IO.Compression.CompressionLevel]::Optimal);$entryStream=$entry.Open();$dexStream=[IO.File]::OpenRead($dexFile);try{$dexStream.CopyTo($entryStream)}finally{$dexStream.Dispose();$entryStream.Dispose()} } finally {$apkZip.Dispose();$apkStream.Dispose()}
Run-Checked (Join-Path $BuildTools 'zipalign.exe') @('-f','-p','4',$unsigned,(Join-Path $buildDir 'aligned.apk'))
$finalApk=Join-Path $Destination 'Мучной Хрущак Android 1.2.apk'
$previousSigningPass=[Environment]::GetEnvironmentVariable('MHR_SIGNING_PASS','Process')
$env:MHR_SIGNING_PASS=[IO.File]::ReadAllText([IO.Path]::GetFullPath($SigningPasswordFile)).Trim()
try {
 Run-Checked (Join-Path $Jdk 'bin\java.exe') @('-jar',(Join-Path $BuildTools 'lib\apksigner.jar'),'sign','--ks',[IO.Path]::GetFullPath($SigningKey),'--ks-type','PKCS12','--ks-key-alias',$SigningKeyAlias,'--ks-pass','env:MHR_SIGNING_PASS','--key-pass','env:MHR_SIGNING_PASS','--v4-signing-enabled','false','--out',$finalApk,(Join-Path $buildDir 'aligned.apk'))
 Run-Checked (Join-Path $Jdk 'bin\java.exe') @('-jar',(Join-Path $BuildTools 'lib\apksigner.jar'),'verify','--verbose',$finalApk)
 Run-Checked (Join-Path $BuildTools 'zipalign.exe') @('-c','-p','4',$finalApk)
} finally {[Environment]::SetEnvironmentVariable('MHR_SIGNING_PASS',$previousSigningPass,'Process')}
Write-Output $finalApk
