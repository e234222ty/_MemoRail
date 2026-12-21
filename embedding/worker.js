// Run the local model off the rendering thread. File handles are resolved by the page.
let extractor;
const modelRoot = 'memorail-models/';
const repository = 'Xenova/multilingual-e5-small';
const modelPrefix = modelRoot + repository + '/';

async function loadModel(files) {
  const urls = [];
  function objectURL(file, type = 'text/javascript') {
    const url = URL.createObjectURL(new Blob([file], {type}));
    urls.push(url);
    return url;
  }

  try {
    const {env, pipeline} = await import(objectURL(files.runtime));
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    env.useBrowserCache = false;
    env.useCustomCache = true;
    // The cache adapter serves only the supplied files. No CDN is contacted.
    env.localModelPath = modelRoot;
    env.customCache = {
      async match(path) {
        if (!path.startsWith(modelPrefix)) return undefined;
        const file = files.model[path.slice(modelPrefix.length)];
        return file ? new Response(file) : undefined;
      },
      async put() {}
    };
    env.backends.onnx.wasm.numThreads = 1;
    env.backends.onnx.wasm.wasmPaths = {
      mjs:objectURL(files.wasmModule),
      wasm:objectURL(files.wasm, 'application/wasm')
    };

    return await pipeline('feature-extraction', repository, {device:'wasm', dtype:'q8'});
  } finally {
    for (const url of urls) URL.revokeObjectURL(url);
  }
}

self.onmessage = async ({data}) => {
  const {id, files, text} = data;
  try {
    if (files) {
      extractor = await loadModel(files);
      self.postMessage({id});
      return;
    }
    // E5 uses the same "query: " prefix on both sides of symmetric similarity.
    const result = await extractor('query: ' + text, {pooling:'mean', normalize:true});
    const vector = Float32Array.from(result.data);
    self.postMessage({id, vector}, [vector.buffer]);
  } catch (error) {
    self.postMessage({id, error:error?.message || '文章埋め込みに失敗しました。'});
  }
};
