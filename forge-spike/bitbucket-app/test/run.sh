#!/bin/sh
# Local tests for the Bitbucket forwarder. Run from bitbucket-app:
#   sh test/run.sh
set -e
node test/retry.test.mjs
node --import ./test/loader.mjs test/forward.test.mjs
