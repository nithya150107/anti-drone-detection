// Lets Node's built-in TypeScript support resolve the project's extension-less relative imports
// ("./foo" -> "./foo.ts" or "./foo/index.ts"), matching how Vite/tsc "bundler" resolution reads the sources.
export async function resolve(specifier, context, nextResolve) {
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[cm]?[jt]sx?$|\.json$/.test(specifier)) {
    for (const suffix of ['.ts', '/index.ts']) {
      try {
        return await nextResolve(specifier + suffix, context);
      } catch {
        /* try next */
      }
    }
  }
  return nextResolve(specifier, context);
}
