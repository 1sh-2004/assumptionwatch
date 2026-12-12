#!/bin/sh
# Rebuild src/arc-core.js from the TypeScript sources in arc-core-src/.
# Needs esbuild: npm i -D esbuild
npx esbuild arc-core-src/entry.ts --bundle --platform=node --format=esm --outfile=src/arc-core.js
