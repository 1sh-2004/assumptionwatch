#!/bin/sh
set -e
npx esbuild src/confluenceTrigger.js --bundle --platform=node --format=esm --outfile=test/trigger.mjs --alias:@forge/api=./test/mock-api3.mjs --log-level=error
node test/run4.mjs 2>&1 | grep -E "PASS|FAIL|Error"
