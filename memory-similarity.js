(function(root) {
  'use strict';
  // 本文の重みを 0〜1 で指定。出来事の重みは残り（1 - bodyWeight）。
  const bodyWeight = 0.5;
  const eventWeight = 1 - bodyWeight;

  const model = 'Xenova/multilingual-e5-small@761b726';
  const version = 'q8-query-mean-l2-v1';
  const dimensions = 384;
  const eventExtractionVersion = 'sentences-v1';
  let worker = null;
  let workerReady = null;
  let nextRequestId = 0;
  const pending = new Map();
  const legacyVectors = new Map();

  function closeWorker(error) {
    worker?.terminate();
    worker = null;
    workerReady = null;
    for (const request of pending.values()) {
      clearTimeout(request.timeout);
      request.reject(error);
    }
    pending.clear();
  }

  function send(message, timeoutMs) {
    return new Promise((resolve, reject) => {
      const id = ++nextRequestId;
      const timeout = setTimeout(() => closeWorker(new Error('文章埋め込みがタイムアウトしました。')), timeoutMs);
      pending.set(id, {resolve, reject, timeout});
      try {
        worker.postMessage({id, ...message});
      } catch (error) {
        closeWorker(error);
      }
    });
  }

  async function startWorker() {
    const get = path => root.MemoRailLocalFiles.getFile('embedding/' + path);
    const modelFiles = ['config.json', 'tokenizer.json', 'tokenizer_config.json'];
    const [source, runtime, wasmModule, wasm, configs, chunks] = await Promise.all([
      get('worker.js'),
      get('vendor/transformers.min.js'),
      get('vendor/ort-wasm-simd-threaded.jsep.mjs'),
      get('vendor/ort-wasm-simd-threaded.jsep.wasm'),
      Promise.all(modelFiles.map(async name => [name, await get('model/' + name)])),
      Promise.all(['00', '01', '02', '03'].map(part => get('model/model-int8.part' + part)))
    ]);
    const url = URL.createObjectURL(new Blob([source], {type:'text/javascript'}));
    try {
      worker = new Worker(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    worker.onmessage = ({data}) => {
      const request = pending.get(data.id);
      if (!request) return;
      clearTimeout(request.timeout);
      pending.delete(data.id);
      if (data.error) request.reject(new Error(data.error));
      else request.resolve(data.vector);
    };
    worker.onerror = event => closeWorker(new Error(event.message || '文章埋め込みを起動できませんでした。'));
    worker.onmessageerror = () => closeWorker(new Error('文章埋め込みの結果を受け取れませんでした。'));

    const modelAssets = Object.fromEntries(configs);
    modelAssets['onnx/model_quantized.onnx'] = new Blob(chunks);
    await send({files:{runtime, wasmModule, wasm, model:modelAssets}}, 120000);
  }

  function vectorLength(vector) {
    if (vector?.length !== dimensions || !vector.every(Number.isFinite)) return 0;
    let sum = 0;
    for (const value of vector) sum += value * value;
    return Number.isFinite(sum) ? Math.sqrt(sum) : 0;
  }

  async function embed(text) {
    if (!workerReady) {
      workerReady = startWorker().catch(error => {
        closeWorker(error);
        throw error;
      });
    }
    await workerReady;
    const vector = await send({text}, 60000);
    if (!vectorLength(vector)) throw new Error('文章埋め込みの結果が正しくありません。');
    return vector;
  }

  // Extract short, chronological passages with observable actions. Keeping the
  // original sentences preserves the people, setting and actions in the record.
  const actionCue = /会っ|出会|訪ね|向か|着い|出かけ|出[てたる]|戻[っり]|乗[っり]|降り|歩[いき]|走[っり]|帰[っり]|作[っり]|買[っい]|食べ|飲[んみ]|撮[っり]|話[しす]|聞[いき]|呼[んび]|手伝|始め|続け|終[えわ]|発表|演奏|練習|勉強|決ま|見つけ|受け[取と]|渡[しす]|教え|教わ|迎え|参加|入[っり]|取り[込こ]|収穫|確認|褒め|祝[っいう]|声をかけ/gu;
  const eventCue = /ある日|ある夜|その日|当日|前日|直前|直後|瞬間|初めて|最後|途中|たとき|た時/u;
  const reflectionCue = /今でも|今も|今では|思い出す|懐かし|忘れたくない|大切に思|気がする|気がした|ことは少なくな|人になりたい|楽しさだと思/u;

  function extractEvent(text) {
    const sentences = (text.match(/[^。！？!?\n]+[。！？!?]*/gu) || [])
      .map(sentence => sentence.trim())
      .filter(Boolean);
    const candidates = sentences.map((sentence, index) => {
      const actions = (sentence.match(actionCue) || []).length;
      const score = Math.min(3, actions) + Number(eventCue.test(sentence))
        + (index === 0 ? 2 : 0) - (reflectionCue.test(sentence) ? 3 : 0);
      return {sentence, index, score};
    });
    const selected = candidates.filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, 3)
      .sort((a, b) => a.index - b.index);
    return selected.map(item => item.sentence).join('\n') || text;
  }

  async function getVector(text, saved, cacheLegacy = false) {
    if (saved?.model === model && saved.version === version &&
        Array.isArray(saved.vector) && vectorLength(saved.vector)) return saved.vector;

    const cached = legacyVectors.get(text);
    if (cached) return cached;
    const vector = await embed(text);
    if (cacheLegacy) legacyVectors.set(text, vector);
    return vector;
  }

  async function getMemoryVectors(text, record) {
    const eventText = extractEvent(text);
    const savedEvent = record?.eventEmbedding;
    const body = await getVector(text, record?.embedding, !!record);
    const reusableEvent = savedEvent?.text === eventText &&
      savedEvent.extractionVersion === eventExtractionVersion;
    const event = eventText === text ? body :
      await getVector(eventText, reusableEvent ? savedEvent : null, !!record);
    return {body, event, eventText};
  }

  function cosine(query, queryLength, vector) {
    let dot = 0;
    for (let i = 0; i < dimensions; i++) dot += query[i] * vector[i];
    return Math.max(-1, Math.min(1, dot / (queryLength * vectorLength(vector))));
  }

  async function select(text, ownId) {
    const candidates = await root.MemoRailLocalFiles.listMemoryCandidates(ownId);
    if (!candidates.length) {
      return {similarMemory:{status:'no_candidates', memoryId:null, similarity:null}};
    }

    if (!Number.isFinite(bodyWeight) || bodyWeight < 0 || bodyWeight > 1) {
      throw new Error('本文の重みには0〜1の数値を設定してください。');
    }
    const query = await getMemoryVectors(text);
    const bodyLength = vectorLength(query.body);
    const eventLength = vectorLength(query.event);
    let best = null;
    for (const record of candidates) {
      const vectors = await getMemoryVectors(record.text, record);
      const bodySimilarity = cosine(query.body, bodyLength, vectors.body);
      const eventSimilarity = cosine(query.event, eventLength, vectors.event);
      const similarity = bodyWeight * bodySimilarity + eventWeight * eventSimilarity;
      if (!best || similarity > best.similarity ||
          (similarity === best.similarity && record.id < best.memoryId)) {
        best = {status:'selected', memoryId:record.id, similarity, bodySimilarity, eventSimilarity};
      }
    }
    return {
      embedding:{model, version, vector:Array.from(query.body)},
      eventEmbedding:{
        model, version, extractionVersion:eventExtractionVersion,
        text:query.eventText, vector:Array.from(query.event)
      },
      similarMemory:{
        ...best, method:'weighted-cosine', model, version,
        eventExtractionVersion, weights:{body:bodyWeight, event:eventWeight}
      }
    };
  }

  root.MemoRailSimilarity = Object.freeze({select});
})(window);
