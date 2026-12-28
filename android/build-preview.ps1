param($JavaHome='D:\Programs\STM32CubeMX\jre')
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$root=(Resolve-Path '../..').Path
$tool="$root\.android-release-work"
$sdk="$tool\platform\android-36\android.jar"
$bt="$tool\build-tools\android-15"
$dest="$root\三栏交付/轻简版"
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
function Copy-PreviewSource($path,$target) {
 $s=[IO.File]::ReadAllText((Resolve-Path $path)).Replace('cn.yuliang.finance.test','cn.yuliang.finance.triopreview3').Replace('>余量<','>余量体验版 3<')
 [IO.File]::WriteAllText($target,$s)
}
Copy-PreviewSource "$src/AndroidManifest.xml" "$stage/AndroidManifest.xml"
Copy-PreviewSource "$src/res/values/strings.xml" "$stage/res/values/strings.xml"
Get-ChildItem "$src/java" -Recurse -Filter *.java |ForEach-Object { Copy-PreviewSource $_.FullName "$stage/java/$($_.Name)" }
Copy-Item $sdk "$stage/android.jar"
$sdk="$stage/android.jar"
Invoke-BuildStep "$bt/aapt2.exe" compile --dir "$stage/res" -o "$stage/res.zip"
Invoke-BuildStep "$bt/aapt2.exe" link -o "$stage/base.apk" -I $sdk --manifest "$stage/AndroidManifest.xml" --java "$stage/java" --min-sdk-version 26 --target-sdk-version 36 --version-code 30330 --version-name 3.3.28-trio.3 "$stage/res.zip"
$files=(Get-ChildItem "$stage/java" -Filter *.java -Recurse).FullName
Invoke-BuildStep "$JavaHome/bin/javac.exe" -encoding UTF-8 --release 8 -classpath $sdk -d "$stage/classes" @files
Invoke-BuildStep "$JavaHome/bin/jar.exe" cf "$stage/code.jar" -C "$stage/classes" .
Invoke-BuildStep "$JavaHome/bin/java.exe" -cp "$bt/lib/d8.jar" com.android.tools.r8.D8 --lib $sdk --min-api 26 --output "$stage/dex" "$stage/code.jar"
Invoke-BuildStep "$JavaHome/bin/jar.exe" uf "$stage/base.apk" -C "$stage/dex" classes.dex -C "$stage" assets
Invoke-BuildStep "$bt/zipalign.exe" -f 4 "$stage/base.apk" "$stage/test.apk"
$pwdPreview=[guid]::NewGuid().ToString('N')
$apk="$dest/Yuliang-3.3.28-trio.3.apk"
try {
 Invoke-BuildStep "$JavaHome/bin/keytool.exe" -genkeypair -alias preview -keystore "$stage/preview.p12" -storepass $pwdPreview -keypass $pwdPreview -keyalg RSA -keysize 2048 -validity 365 -dname "CN=Local Yuliang Preview"
 Invoke-BuildStep "$JavaHome/bin/java.exe" -jar "$bt/lib/apksigner.jar" sign --ks "$stage/preview.p12" --ks-pass "pass:$pwdPreview" --out "$stage/preview.apk" "$stage/test.apk"
 Invoke-BuildStep "$JavaHome/bin/java.exe" -jar "$bt/lib/apksigner.jar" verify --verbose --print-certs "$stage/preview.apk"
 Invoke-BuildStep "$bt/zipalign.exe" -c 4 "$stage/preview.apk"
 Add-Type -AssemblyName System.IO.Compression.FileSystem
 $zip=[IO.Compression.ZipFile]::OpenRead("$stage/preview.apk")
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
 Copy-Item "$stage/preview.apk" $apk
 & "$bt/aapt2.exe" dump badging $apk |Select-String 'package:|application-label:|sdkVersion'
 Get-FileHash $apk |Format-List
} finally {
 if(Test-Path -LiteralPath "$stage/preview.p12"){Remove-Item -LiteralPath "$stage/preview.p12"}
}
