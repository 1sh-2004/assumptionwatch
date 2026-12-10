#!/bin/sh
set -e
A="--alias:@forge/kvs=./test/mock-kvs.mjs --alias:@forge/api=./test/mock-api2.mjs --alias:@forge/resolver=./test/mock-resolver.mjs --loader:.jsx=jsx"
npx esbuild src/index.jsx --bundle --platform=node --format=esm --outfile=test/ingest.mjs $A --log-level=error
npx esbuild src/resolver.js --bundle --platform=node --format=esm --outfile=test/resolver.mjs $A --log-level=error
npx esbuild src/confluence.js --bundle --platform=node --format=esm --outfile=test/confluence.mjs --log-level=error
node test/run3.mjs 2>&1 | grep -E "PASS|FAIL|Error"
