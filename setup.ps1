# Восстанавливает встроенный Python для онлайн-функций (в git не хранится).
# Нужны интернет и Python 3 с pip в PATH. Запустить один раз перед `cargo build`.
$ErrorActionPreference = 'Stop'
$version = '3.12.10'
$dir = Join-Path $PSScriptRoot 'src-tauri\resources\sidecar'
$zip = Join-Path $env:TEMP "python-$version-embed-amd64.zip"

Invoke-WebRequest "https://www.python.org/ftp/python/$version/python-$version-embed-amd64.zip" -OutFile $zip
Expand-Archive $zip -DestinationPath $dir -Force
Remove-Item $zip

# Встраиваемый Python не видит site-packages, пока не включён `import site`.
$pth = Join-Path $dir 'python312._pth'
(Get-Content $pth) -replace '^#\s*import site', 'import site' | Set-Content $pth -Encoding ascii

python -m pip install --target (Join-Path $dir 'Lib\site-packages') --upgrade --no-deps `
    --only-binary=:all: --python-version 3.12 --platform win_amd64 `
    anime-parsers-ru==1.18.0 requests==2.34.2 urllib3==2.8.1 certifi idna==3.22 charset-normalizer==3.5.3 `
    beautifulsoup4==4.15.0 soupsieve==4.1.6 typing_extensions PySocks==1.7.1 yt-dlp
if ($LASTEXITCODE) { throw "pip failed" }

& (Join-Path $dir 'python.exe') -B -c "import anime_parsers_ru, yt_dlp; print('sidecar ready')"

# Скомпилированные файлы Python не нужны: они только увеличивают установщик.
Get-ChildItem $dir -Recurse -Directory -Filter __pycache__ | Remove-Item -Recurse -Force
