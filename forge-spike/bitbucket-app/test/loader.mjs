// Registers module hooks so the forwarder test can import src/index.jsx under plain
// Node: '@forge/api' resolves to the mock and .jsx files load as ES modules.
// Run from bitbucket-app:  node --import ./test/loader.mjs test/forward.test.mjs
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
