FROM golang:1.27.5-alpine3.24@sha256:b06f2e2c1335c73a9a528db388690cf5190e2d93d1352bfe962ddd2cfc21b968 AS scanner-build
RUN apk add --no-cache patch
COPY docker/scanners/build.sh /build.sh
WORKDIR /src/grype
COPY docker/scanners/grype/go.mod docker/scanners/grype/go.sum ./
COPY docker/scanners/grype/prepare-ar-patch.sh docker/scanners/grype/ar-negative-size.patch docker/scanners/grype/ar-negative-size_test.go /grype-patches/
RUN sh /build.sh grype
WORKDIR /src/trivy
COPY docker/scanners/trivy/go.mod docker/scanners/trivy/go.sum ./
RUN sh /build.sh trivy
WORKDIR /src/docker-cli
COPY docker/scanners/docker-cli/go.mod docker/scanners/docker-cli/go.sum ./
COPY docker/scanners/build-cli.sh /build-cli.sh
RUN sh /build-cli.sh
WORKDIR /src/compose
COPY docker/scanners/compose/go.mod docker/scanners/compose/go.sum ./
COPY docker/scanners/build-compose.sh /build-compose.sh
RUN sh /build-compose.sh


### Base ###
FROM node:24.24.0-alpine3.24@sha256:0a86784c21bbebb1d901d01fcfb06659da580c0d7e81a712d93e4fa2fb3a89f0 AS base

# Keep the package manager itself pinned and audited alongside application code.
RUN npm install --global npm@12.2.1 --ignore-scripts

# SECURITY: Upgrade all Alpine packages to get latest security patches
RUN apk update && apk upgrade --no-cache

# System tools + Docker CLI/Compose plugin
# Compose is executed from inside Docker Dash for stack plans, Git deploys,
# pull-request previews, and OCI Compose artifacts.
# Prefer the stable curl update. Until it ships there, fetch only the two
# signed curl 8.24.0-r0 APKs from Alpine edge. Resolve all other packages
# against the base image repositories, including curl library dependencies.
RUN set -eu; \
    set -- 'curl>=8.24.0-r0' 'libcurl>=8.24.0-r0'; \
    curl_apks=; \
    if ! apk add --no-cache --simulate "$@" >/dev/null 2>&1; then \
      curl_apks="$(mktemp -d)"; \
      apk fetch --no-cache --repositories-file /dev/null \
        --repository https://dl-cdn.alpinelinux.org/alpine/edge/main \
        --output "$curl_apks" curl=8.24.0-r0 libcurl=8.24.0-r0; \
      set -- "$curl_apks/curl-8.24.0-r0.apk" "$curl_apks/libcurl-8.24.0-r0.apk"; \
      apk verify "$@"; \
    fi; \
    apk add --no-cache tini 'git>=2.54.1-r0' 'openssh-client-default>=10.3_p1-r2' \
      'openssl>=3.5.10-r0' 'libssl3>=3.5.10-r0' 'libcrypto3>=3.5.10-r0' \
      'libexpat>=2.10.0-r0' 'zlib>=1.4-r0' \
      'busybox>=1.37.0-r35' 'busybox-binsh>=1.37.0-r35' 'ssl_client>=1.37.0-r35' "$@"; \
    if [ -n "$curl_apks" ]; then rm -- "$@" && rmdir "$curl_apks"; fi

# Use the verified source build instead of Alpine's independently packaged CLI.
COPY --from=scanner-build /out/docker-cli /usr/local/bin/docker
COPY docker/scanners/docker-cli.LICENSE /usr/share/licenses/docker-cli/LICENSE

# Verified upstream Compose 5.6.0 source with current containerd dependencies.
# Build provenance is included with the other security rebuilds below.
COPY --from=scanner-build /out/docker-compose /usr/libexec/docker/cli-plugins/docker-compose

# Verified source builds with pinned dependency security fixes and provenance.
COPY --from=scanner-build /out/trivy /out/grype /usr/local/bin/
COPY --from=scanner-build /out/*.txt /out/*.json /out/*.sha256 /out/*.LICENSE /out/*.mod /usr/share/docker-dash/scanners/

# Docker Scout is temporarily excluded: its latest published binary embeds
# vulnerable dependencies and its plugin source is not publicly available for
# a security rebuild. See docs/audits/2026-09-20-scout-exclusion.md.

WORKDIR /app
COPY package*.json ./
ENV NODE_ENV=production

### Development ###
FROM base AS development
ENV NODE_ENV=development
# The development image provides source bind mounts + node --watch at runtime.
# Test-only native packages (notably canvas) need a full compiler toolchain and
# are intentionally kept in CI/local test environments, not this runtime image.
RUN npm ci --omit=dev --strict-allow-scripts
COPY . .
RUN mkdir -p /data
EXPOSE 8101
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "--watch", "src/server.js"]

### Production dependencies ###
FROM base AS deps
# Install the audited, reproducible production dependency tree.
RUN npm ci --omit=dev --strict-allow-scripts

### Production ###
FROM base AS production
COPY --from=deps /app/node_modules ./node_modules
COPY src/ ./src/
COPY public/ ./public/
COPY docker/ai-compute/ollama.Dockerfile ./docker/ai-compute/ollama.Dockerfile
COPY entrypoint.sh ./
COPY package.json README.md LICENSE CONTRIBUTING.md .env.example .gitignore ./
# npm is needed only in the dependency stage. Removing it from the runtime image
# avoids shipping its package graph and reduces the production attack surface.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
    && mkdir -p /data \
    && chmod +x /app/entrypoint.sh

# Version label — read from package.json at build time
ARG APP_VERSION=unknown
LABEL org.opencontainers.image.title="Docker Dash" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.description="Full-featured Docker management dashboard" \
      org.opencontainers.image.source="https://github.com/bogdanpricop/docker-dash" \
      org.opencontainers.image.authors="Bogdan Pricop <bogdan.pricop@gmail.com>" \
      org.opencontainers.image.licenses="MIT"

EXPOSE 8101
HEALTHCHECK --interval=30s --timeout=5s --retries=3 --start-period=10s \
  CMD sh -c "curl --fail --silent --show-error --max-time 4 http://localhost:\${APP_PORT:-8101}/api/health >/dev/null || exit 1"
ENTRYPOINT ["/sbin/tini", "--", "/app/entrypoint.sh"]
CMD ["node", "src/server.js"]
