/**
 * ortRuntime.ts — one place that configures onnxruntime-web and loads model files.
 *
 * - onnxruntime-web is imported lazily so that modules which only need the pure
 *   post-processing code (and the unit tests) never pull in the WASM runtime.
 * - WASM binaries are served from /public (same origin). The previous CDN fallback was removed:
 *   it pinned a different runtime version than the installed package and made a network call
 *   from a defence dashboard.
 * - Model bytes are fetched explicitly so a missing file produces a clear error. (Vite's dev server
 *   answers unknown paths with index.html and status 200, which ORT would otherwise report as an
 *   unreadable-model error.)
 */

export interface OrtTensorLike {
  data: ArrayLike<number> | ArrayBufferView;
  dims: readonly number[];
}

export interface OrtSessionLike {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run(feeds: Record<string, unknown>): Promise<Record<string, OrtTensorLike>>;
  release?: () => Promise<void> | void;
}

export interface LoadedOrtSession {
  session: OrtSessionLike;
  createTensor: (data: Float32Array, dims: number[]) => unknown;
}

export class ModelLoadError extends Error {
  readonly kind: 'missing' | 'invalid' | 'runtime';
  constructor(kind: 'missing' | 'invalid' | 'runtime', message: string) {
    super(message);
    this.name = 'ModelLoadError';
    this.kind = kind;
  }
}

type OrtModule = typeof import('onnxruntime-web');
let ortPromise: Promise<OrtModule> | null = null;

export function getOrt(): Promise<OrtModule> {
  if (!ortPromise) {
    ortPromise = import('onnxruntime-web').then((ort) => {
      ort.env.wasm.numThreads = 1;
      if (typeof window !== 'undefined') ort.env.wasm.wasmPaths = window.location.origin + '/';
      return ort;
    });
    ortPromise.catch(() => {
      ortPromise = null; // allow a retry after a transient failure
    });
  }
  return ortPromise;
}

export async function fetchModelBytes(url: string): Promise<Uint8Array> {
  let res: Response;
  try {
    res = await fetch(url, { cache: 'no-cache' });
  } catch (e) {
    throw new ModelLoadError('runtime', `Could not fetch model ${url}: ${(e as Error).message}`);
  }
  if (!res.ok) {
    throw new ModelLoadError('missing', `Model file not found: ${url} (HTTP ${res.status})`);
  }
  const type = res.headers.get('content-type') ?? '';
  if (type.includes('text/html')) {
    throw new ModelLoadError('missing', `Model file not found: ${url} (server returned an HTML page instead of a model)`);
  }
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength < 64) throw new ModelLoadError('invalid', `Model file ${url} is empty or truncated (${buf.byteLength} bytes)`);
  return buf;
}

/** Create an ORT session for a model URL on the WASM execution provider. */
export async function loadOrtSession(url: string): Promise<LoadedOrtSession> {
  const bytes = await fetchModelBytes(url);
  const ort = await getOrt();
  try {
    const session = await ort.InferenceSession.create(bytes, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    });
    return {
      session: session as unknown as OrtSessionLike,
      createTensor: (data, dims) => new ort.Tensor('float32', data, dims),
    };
  } catch (e) {
    throw new ModelLoadError('invalid', `ONNX Runtime could not load ${url}: ${(e as Error).message}`);
  }
}
