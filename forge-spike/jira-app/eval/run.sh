#!/bin/sh
# Usage: sh eval/run.sh [dev|holdout|all]
set -e
npx esbuild eval/run.mjs --bundle --platform=node --format=esm --outfile=eval/.out.mjs --log-level=error
node eval/.out.mjs "$@"
