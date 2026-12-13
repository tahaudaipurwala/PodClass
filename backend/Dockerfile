# PodClass backend image (C++20, Linux, GCC).  NOT built in the project's sandbox: see docs/DEPLOYMENT.md.
# Build from the repository root:   docker build -f backend/Dockerfile -t podclass-backend .
# Speech models are NOT baked in (350 MB+); mount them and set PODCLASS_TTS_MODEL_DIR (see deploy/docker-compose.yml).

FROM ubuntu:24.04 AS build
ENV DEBIAN_FRONTEND=noninteractive VCPKG_DISABLE_METRICS=1 VCPKG_ROOT=/opt/vcpkg
RUN apt-get update && apt-get install -y --no-install-recommends \
        build-essential cmake ninja-build git curl zip unzip tar pkg-config ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY backend/vcpkg.json backend/vcpkg.json
# vcpkg at the exact baseline the project pins, so library versions match the tests.
RUN BASELINE=$(sed -n 's/.*"builtin-baseline": *"\([0-9a-f]*\)".*/\1/p' backend/vcpkg.json) \
    && git clone https://github.com/microsoft/vcpkg.git "$VCPKG_ROOT" \
    && git -C "$VCPKG_ROOT" checkout "$BASELINE" \
    && "$VCPKG_ROOT/bootstrap-vcpkg.sh" -disableMetrics
COPY backend backend
# Optional text-to-speech: pass an unpacked sherpa-onnx prebuilt (shared libraries) from the build context, e.g.
#   --build-arg SHERPA_ONNX_DIR=third_party/sherpa-onnx   (the folder must contain include/ and lib/)
ARG SHERPA_ONNX_DIR=""
COPY . /ctx
RUN set -eux; \
    EXTRA=""; \
    if [ -n "$SHERPA_ONNX_DIR" ]; then cp -r "/ctx/$SHERPA_ONNX_DIR" /opt/sherpa; EXTRA="-DPODCLASS_WITH_SHERPA=ON -DSHERPA_ONNX_ROOT=/opt/sherpa"; fi; \
    cmake -S backend -B /build -G Ninja -DCMAKE_BUILD_TYPE=Release -DPODCLASS_BUILD_TESTS=OFF \
          -DCMAKE_TOOLCHAIN_FILE="$VCPKG_ROOT/scripts/buildsystems/vcpkg.cmake" $EXTRA; \
    cmake --build /build --target podclass_server; \
    mkdir -p /opt/sherpa/lib && cp /build/podclass_server /usr/local/bin/podclass_server

FROM ubuntu:24.04 AS runtime
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libstdc++6 espeak-ng \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --home-dir /data --shell /usr/sbin/nologin podclass \
    && mkdir -p /data && chown podclass /data
COPY --from=build /usr/local/bin/podclass_server /usr/local/bin/podclass_server
# Shared libraries of the optional speech engine (empty folder when it was not requested).
COPY --from=build /opt/sherpa/lib/ /usr/local/lib/
RUN ldconfig
USER podclass
VOLUME /data
EXPOSE 8080
# Keys and settings arrive as environment variables at run time, never inside the image.
# --env-file points at a file that does not exist: the server then uses the real environment only.
ENTRYPOINT ["podclass_server", "--host", "0.0.0.0", "--port", "8080", "--data-dir", "/data", "--env-file", "/nonexistent.env"]
