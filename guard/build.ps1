# Builds guard\LockInGuard.apk with the Android SDK on this PC (no Gradle needed).
#   powershell -ExecutionPolicy Bypass -File guard\build.ps1
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
$bt = "$sdk\build-tools\34.0.0"
$jar = "$sdk\platforms\android-34\android.jar"
$jdk = 'C:\Program Files\Eclipse Adoptium\jdk-17.0.18.8-hotspot\bin'
$out = "$here\build"
$ks = "$env:USERPROFILE\.lockin-guard.keystore"   # signing key stays outside the repo

function Run($exe) { & $exe @args; if ($LASTEXITCODE -ne 0) { throw "$exe failed ($LASTEXITCODE)" } }

Remove-Item $out -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force "$out\gen", "$out\classes", "$out\test" | Out-Null

# 1. logic tests on the PC first
Run "$jdk\javac.exe" --release 17 -encoding UTF-8 -d "$out\test" "$here\src\app\lockin\guard\Rules.java" "$here\test\RulesTest.java"
Run "$jdk\java.exe" -cp "$out\test" RulesTest

# 2. resources + manifest
Run "$bt\aapt2.exe" compile --dir "$here\res" -o "$out\res.zip"
Run "$bt\aapt2.exe" link -I $jar --manifest "$here\AndroidManifest.xml" --java "$out\gen" -o "$out\unsigned.apk" "$out\res.zip" `
  --min-sdk-version 26 --target-sdk-version 34 --version-code 1 --version-name 1.0

# 3. Java to dex
$src = (Get-ChildItem "$here\src", "$out\gen" -Recurse -Filter *.java).FullName
Run "$jdk\javac.exe" --release 11 -encoding UTF-8 -classpath $jar -d "$out\classes" @src
$classes = (Get-ChildItem "$out\classes" -Recurse -Filter *.class).FullName
Run "$bt\d8.bat" --lib $jar --min-api 26 --release --output $out @classes

# 4. package, align, sign
Push-Location $out; Run "$bt\aapt.exe" add unsigned.apk classes.dex | Out-Null; Pop-Location
Run "$bt\zipalign.exe" -f -p 4 "$out\unsigned.apk" "$out\aligned.apk"
if (-not (Test-Path $ks)) {
  Run "$jdk\keytool.exe" -genkeypair -keystore $ks -alias guard -keyalg RSA -keysize 2048 -validity 10000 `
    -storepass android -keypass android -dname "CN=Lock In Guard"
}
Run "$bt\apksigner.bat" sign --ks $ks --ks-pass pass:android --key-pass pass:android --out "$here\LockInGuard.apk" "$out\aligned.apk"
Run "$bt\apksigner.bat" verify "$here\LockInGuard.apk"
"Built $here\LockInGuard.apk ($([math]::Round((Get-Item "$here\LockInGuard.apk").Length / 1KB)) KB)"
