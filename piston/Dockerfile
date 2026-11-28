# Piston with language runtimes baked in.
#
# Why bake? Stock Piston downloads runtimes (~1 GB) on first start via its API.
# With autoscaling, every new droplet would spend minutes downloading before it can
# take work — exactly when we need capacity fastest. Baking makes the image
# self-contained, versioned and reproducible: a new droplet pulls one image and is ready.
#
# Build (CI does this):  docker build --platform linux/amd64 -t piston-runtimes ./piston
FROM ghcr.io/engineer-man/piston:latest

# Keep this list in sync with worker/src/languages.ts.
# TypeScript is intentionally absent: the worker transpiles TS -> JS once per submission
# and runs it on the node runtime (see docs/ARCHITECTURE.md, "TypeScript").
ARG PISTON_PACKAGES="node=20.11.1 python=3.12.0 java=15.0.2 mono=6.12.0"

COPY install-packages.js /tmp/install-packages.js

# Install through Piston's own installer so checksums and the cached .env are handled
# exactly like a normal install. Piston keeps the downloaded archives next to the
# unpacked runtimes (~660 MB) - delete them in the same layer so they never ship.
RUN mkdir -p /piston/packages \
    && node /tmp/install-packages.js ${PISTON_PACKAGES} \
    && rm -f /tmp/install-packages.js /piston/packages/*/*/pkg.tar.gz \
    && chown -R piston:piston /piston

COPY entrypoint.sh /piston_api/src/fast-entrypoint.sh
RUN chmod +x /piston_api/src/fast-entrypoint.sh
CMD ["/piston_api/src/fast-entrypoint.sh"]
