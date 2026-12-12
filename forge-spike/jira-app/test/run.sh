#!/bin/sh
# Local tests with fake Forge storage, a fake Jira API and a fake Confluence API. Run from jira-app:
#   npm i -D esbuild && sh test/run.sh
set -e
A="--alias:@forge/kvs=./test/mock-kvs.mjs --alias:@forge/api=./test/mock-api.mjs --loader:.jsx=jsx"
R="--alias:@forge/kvs=./test/mock-kvs.mjs --alias:@forge/api=./test/mock-api2.mjs --alias:@forge/resolver=./test/mock-resolver.mjs --loader:.jsx=jsx"
npx esbuild src/index.jsx --bundle --platform=node --format=esm --outfile=test/app.mjs $A --log-level=error
# run.mjs drives review operations through the resolver (the review webtrigger is gone),
# so its bundle is needed here too (identical to the one run2.sh builds).
npx esbuild src/resolver.js --bundle --platform=node --format=esm --outfile=test/resolver.mjs $R --log-level=error
node test/run.mjs 2>&1 | grep -E "PASS|FAIL|Error"
sh test/run2.sh
sh test/run3.sh
sh test/run4.sh
