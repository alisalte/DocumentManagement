#!/usr/bin/env bash
# Builds the Windows scan agent (scanner-agent/) as a single self-contained exe and packs it
# as frontend/public/downloads/dms-scan-agent.zip so the web app can offer it for download.
# Runs the .NET SDK in Docker; no dotnet install needed on the host.
#
#   scripts/build-scan-agent.sh
set -euo pipefail

cd "$(dirname "$0")/.."
SDK_IMAGE="${DOTNET_SDK_IMAGE:-mcr.microsoft.com/dotnet/sdk:10.0}"

docker run --rm \
  -v "$PWD/scanner-agent:/src" \
  -w /src \
  "$SDK_IMAGE" \
  dotnet publish -c Release -r win-x64 --self-contained \
    -p:PublishSingleFile=true \
    -p:IncludeNativeLibrariesForSelfExtract=true \
    -o out

mkdir -p frontend/public/downloads
python3 - <<'PY'
import zipfile, os
dst = "frontend/public/downloads/dms-scan-agent.zip"
with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
    z.write("scanner-agent/out/DmsScanAgent.exe", "DmsScanAgent.exe")
    z.write("scanner-agent/install.bat", "install.bat")
    z.write("scanner-agent/uninstall.bat", "uninstall.bat")
print(dst, os.path.getsize(dst) // 1024 // 1024, "MB")
PY
