import { createRequire } from 'node:module';
const require = createRequire('/home/claude/.npm-global/lib/node_modules/tsx/package.json');
const esbuild = require('esbuild');
await esbuild.build({
  entryPoints: [new URL('./entry.ts', import.meta.url).pathname],
  bundle: true, format: 'esm', outfile: process.argv[2] ?? '/tmp/e2e/bundle.js', target: 'es2022',
  external: ['onnxruntime-web', '@tensorflow-models/coco-ssd', '@tensorflow-models/mobilenet', '@tensorflow/tfjs'], logLevel: 'info',
});
