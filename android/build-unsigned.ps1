param($JavaHome='D:\Programs\STM32CubeMX\jre')
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$root=(Resolve-Path '../..').Path
$tool="$root\.android-release-work"
$sdk="$tool\platform\android-36\android.jar"
$bt="$tool\build-tools\android-15"
$dest="$root\三栏交付/v5.0.3"
$stage=Join-Path $env:TEMP ("yl-preview-"+[guid]::NewGuid())
$src='android/android/app/src/main'
function Invoke-BuildStep { $command=$args[0]; $args=$args[1..($args.Count-1)]
 & $command @args
 if ($LASTEXITCODE) {throw "$command failed $LASTEXITCODE"}
}
Invoke-BuildStep node prepare.cjs "$tool\windows-source-323\yuliang-source-v3.2.3-public\build"
New-Item -ItemType Directory -Force $dest,"$stage/assets","$stage/classes","$stage/dex","$stage/java" |Out-Null
New-Item -ItemType Directory "$stage/assets/www" | Out-Null
foreach($asset in 'index.html','trio.css','trio.js','mobile.js','balance-reminder.js','payment-rules.js','payment-inbox.js','ocr.js') {
 Copy-Item "android/www/$asset" "$stage/assets/www"
}
Get-ChildItem -LiteralPath 'android/www' -File -Filter 'brand-*.svg' | Copy-Item -Destination "$stage/assets/www"
Copy-Item "$src/res" "$stage/res" -Recurse
Copy-Item "$src/AndroidManifest.xml" "$stage/AndroidManifest.xml"
Copy-Item "$src/java/*" "$stage/java" -Recurse
Copy-Item $sdk "$stage/android.jar"
$sdk="$stage/android.jar"
Invoke-BuildStep "$bt/aapt2.exe" compile --dir "$stage/res" -o "$stage/res.zip"
Invoke-BuildStep "$bt/aapt2.exe" link -o "$stage/base.apk" -I $sdk --manifest "$stage/AndroidManifest.xml" --java "$stage/java" --min-sdk-version 26 --target-sdk-version 36 --version-code 50003 --version-name 5.0.3 "$stage/res.zip"
$files=(Get-ChildItem "$stage/java" -Filter *.java -Recurse).FullName
Invoke-BuildStep "$JavaHome/bin/javac.exe" -encoding UTF-8 --release 8 -classpath $sdk -d "$stage/classes" @files
Invoke-BuildStep "$JavaHome/bin/jar.exe" cf "$stage/code.jar" -C "$stage/classes" .
Invoke-BuildStep "$JavaHome/bin/java.exe" -cp "$bt/lib/d8.jar" com.android.tools.r8.D8 --lib $sdk --min-api 26 --output "$stage/dex" "$stage/code.jar"
Invoke-BuildStep "$JavaHome/bin/jar.exe" uf "$stage/base.apk" -C "$stage/dex" classes.dex -C "$stage" assets
Invoke-BuildStep "$bt/zipalign.exe" -f 4 "$stage/base.apk" "$stage/test.apk"
$apk="$dest/yuliang-android-v5.0.3-unsigned.apk"
 Invoke-BuildStep "$bt/zipalign.exe" -c 4 "$stage/test.apk"
 Add-Type -AssemblyName System.IO.Compression.FileSystem
 $zip=[IO.Compression.ZipFile]::OpenRead("$stage/test.apk")
 try {
  $proof=foreach($asset in Get-ChildItem "$stage/assets/www" -File) {
   $entry=$zip.GetEntry("assets/www/"+$asset.Name)
   if(!$entry){throw "Missing APK web asset $($asset.Name)"}
   $stream=$entry.Open()
   try {$hash=(Get-FileHash -InputStream $stream).Hash} finally {$stream.Dispose()}
   if((Get-FileHash $asset.FullName).Hash -ne $hash){throw "APK asset mismatch $($asset.Name)"}
   "$($entry.FullName) $hash"
  }
  $proof | Set-Content "$dest/packaged.txt" -Encoding UTF8
 } finally {$zip.Dispose()}
 Copy-Item "$stage/test.apk" $apk
 & "$bt/aapt2.exe" dump badging $apk |Select-String 'package:|application-label:|sdkVersion'
 Get-FileHash $apk |Format-List
