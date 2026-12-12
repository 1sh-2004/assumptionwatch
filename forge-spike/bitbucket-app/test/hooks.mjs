import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Map the Forge API import to the local mock (captured diff fetch + forwarded requests).
export async function resolve(specifier, context, next) {
  if (specifier === '@forge/api') {
    return { url: new URL('./mock-api-bb.mjs', import.meta.url).href, shortCircuit: true };
  }
  // Forge/esbuild-style extensionless relative imports: ./retry -> ./retry.js
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[a-z]+$/i.test(specifier)) {
    return next(specifier + '.js', context);
  }
  return next(specifier, context);
}

// Load .jsx files (no JSX inside them) as ES modules without a bundler.
export async function load(url, context, next) {
  if (url.endsWith('.jsx')) {
    const source = await readFile(fileURLToPath(url), 'utf8');
    return { format: 'module', source, shortCircuit: true };
  }
  return next(url, context);
}
