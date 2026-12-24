#!/usr/bin/env bash
set -euo pipefail

# Clean export helper: copies only public release artifacts (never .lab-state/ or experiments/)
# Usage: ./scripts/export-release.sh <version> <private-repo-dir> [out-dir]
VERSION="${1:?usage: $0 <version> <private-repo-dir> [out-dir]}"
SRC="${2:?usage: $0 <version> <private-repo-dir> [out-dir]}"
OUT="${3:-./dist/${VERSION}}"

mkdir -p "${OUT}"

cp -f "${SRC}/target/release/helios" "${OUT}/helios-${VERSION}-linux-x86_64"
cp -f "${SRC}/target/release/libhelios_rt.a" "${OUT}/libhelios_rt.a"
cp -f "${SRC}/target/release/libhelios_rt_fast.a" "${OUT}/libhelios_rt_fast.a"
cp -f "${SRC}/target/release/libhelios_rt_musl.a" "${OUT}/libhelios_rt_musl.a"
cp -f "${SRC}/target/release/libhelios_rt_musl_fast.a" "${OUT}/libhelios_rt_musl_fast.a"

(cd "${OUT}" && sha256sum ./* > SHA256SUMS.txt)
echo "Exported clean release artifacts to ${OUT}"
