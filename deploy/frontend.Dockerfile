# The web frontend: built with Node, served by nginx, which also proxies /api to the API
# container. Same origin for the browser, so no CORS and no API URL baked into the bundle.

# The Windows scan agent is packed into the build, so a fresh checkout (no
# frontend/public/downloads/dms-scan-agent.zip on disk) still produces a valid zip.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS scanagent-build
WORKDIR /src
COPY --from=scanagent . .
# MSBuild's ZipDirectory packs the zip, so no apt (Debian mirrors may be unreachable).
RUN rm -rf out bin obj && dotnet publish DmsScanAgent.csproj -c Release -r win-x64 --self-contained \
      -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -o out \
 && mkdir -p /pkg/files \
 && cp out/DmsScanAgent.exe install.bat uninstall.bat /pkg/files/ \
 && printf '%s\n' \
      '<Project xmlns="http://schemas.microsoft.com/developer/msbuild/2003">' \
      '  <Target Name="Zip">' \
      '    <ZipDirectory SourceDirectory="/pkg/files" DestinationFile="/pkg/dms-scan-agent.zip" Overwrite="true" />' \
      '  </Target>' \
      '</Project>' > /tmp/zip.proj \
 && dotnet msbuild /tmp/zip.proj -t:Zip -v:q

FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
# The zip built in the scanagent stage (fresh, from the committed agent source) wins over any
# locally built copy in public/downloads.
COPY --from=scanagent-build /pkg/dms-scan-agent.zip public/downloads/dms-scan-agent.zip
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
# Empty base URL: the bundle calls /api/... on whatever host serves it.
ENV VITE_API_BASE_URL=""
RUN npm run build

FROM nginx:alpine AS runtime
# Non-root: listen on 8080 (already in default.conf), writable pid/cache for the nginx user.
RUN mkdir -p /var/cache/nginx /tmp/nginx \
 && chown -R nginx:nginx /usr/share/nginx/html /var/cache/nginx /tmp/nginx \
 && sed -i 's@pid\s\+.*\;@pid /tmp/nginx/nginx.pid;@' /etc/nginx/nginx.conf \
 && chown -R nginx:nginx /etc/nginx/conf.d && sed -i '/^user /d' /etc/nginx/nginx.conf
COPY --from=build --chown=nginx:nginx /app/dist /usr/share/nginx/html
# The scan-agent zip lives outside the scanner-apk volume mount, so an empty volume
# cannot shadow it with the SPA fallback (a ~1 KB HTML page saved as .zip).
COPY --from=build --chown=nginx:nginx /app/dist/downloads/dms-scan-agent.zip /usr/share/nginx/agent-downloads/dms-scan-agent.zip
COPY --from=nginxconf --chown=nginx:nginx default.conf /etc/nginx/conf.d/default.conf
USER nginx
EXPOSE 8080
