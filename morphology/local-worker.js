// MemoRail file:// classic-worker bundle. Contains the existing Sudachi WASM
// JS binding and dictionary-loader, adapted only to accept local bytes.
// A classic Blob worker is necessary because Chromium blocks file:// module workers.
const __localSudachi=(()=>{
/* @ts-self-types="./sudachi_wasm.d.ts" */

/**
 * A Sudachi tokenizer that holds a loaded dictionary.
 *
 * Construct with `new Tokenizer(dictBytes)` where `dictBytes` is a `Uint8Array`
 * containing the raw bytes of a Sudachi system dictionary (`.dic` file).
 */
class Tokenizer {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        TokenizerFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_tokenizer_free(ptr, 0);
    }
    /**
     * Perform POS-aware Kana-Kanji Conversion on hiragana text.
     *
     * The dictionary's main trie is reading-keyed (hiragana), so the Viterbi
     * lattice search directly considers kanji candidates during segmentation
     * and path selection. Each morpheme's word_info surface is the kanji form
     * chosen by the language model (connection costs + word costs).
     *
     * Functional POS (助詞, 助動詞, etc.) naturally remain in hiragana because
     * their word_info surfaces are hiragana.
     *
     * @param text  - Hiragana input text to convert.
     * @param mode  - Split mode: `"A"`, `"B"`, or `"C"` (default).
     * @returns     Array of `{ kkcSurface, originalSurface, readingForm,
     *              dictionaryForm, normalizedForm, partOfSpeech, isOov,
     *              candidates, begin, end }` objects.
     *
     * ```js
     * const result = tokenizer.kkc_convert("きょうはいいてんきですね。", "C");
     * const converted = result.map(m => m.kkcSurface).join("");
     * // → "今日はいい天気ですね。"
     * ```
     * @param {string} text
     * @param {string} mode
     * @returns {any}
     */
    kkc_convert(text, mode) {
        const ptr0 = passStringToWasm0(text, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passStringToWasm0(mode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        const ret = wasm.tokenizer_kkc_convert(this.__wbg_ptr, ptr0, len0, ptr1, len1);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Look up all dictionary entries whose reading matches `hiragana` and return
     * them as a ranked list of KKC candidates.
     *
     * This is the core of KKC (Kana-Kanji Conversion): given a hiragana reading,
     * enumerate every word in the dictionary that has that reading, then sort by
     * word cost so the most likely kanji surface appears first.
     *
     * @param hiragana - Hiragana reading to look up (e.g. `"あめ"`).
     * @returns Array of `{ surface, dictionaryForm, readingForm, partOfSpeech, cost }`
     *          sorted by cost ascending (lower = higher priority).
     *
     * ```js
     * const candidates = tokenizer.lookup_by_reading("あめ");
     * // → [{ surface: "雨", dictionaryForm: "雨", cost: 5432, … },
     * //    { surface: "飴", dictionaryForm: "飴", cost: 6789, … }, …]
     * ```
     * @param {string} hiragana
     * @returns {any}
     */
    lookup_by_reading(hiragana) {
        const ptr0 = passStringToWasm0(hiragana, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.tokenizer_lookup_by_reading(this.__wbg_ptr, ptr0, len0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Create a tokenizer from the raw bytes of a Sudachi system dictionary.
     *
     * ```js
     * const response = await fetch("system_core.dic");
     * const dictBytes = new Uint8Array(await response.arrayBuffer());
     * const tokenizer = new Tokenizer(dictBytes);
     * ```
     * @param {Uint8Array} dict_bytes
     */
    constructor(dict_bytes) {
        const ptr0 = passArray8ToWasm0(dict_bytes, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.tokenizer_new(ptr0, len0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0] >>> 0;
        TokenizerFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * Tokenize Japanese text and return an array of morpheme objects.
     *
     * @param text  - Input Japanese text.
     * @param mode  - Split mode: `"A"` (short), `"B"` (middle), or `"C"` (default, named-entity).
     * @returns     Array of `{ surface, dictionaryForm, readingForm, normalizedForm,
     *              partOfSpeech, isOov, begin, end }` objects.
     *
     * ```js
     * const morphemes = tokenizer.tokenize("今日はいい天気ですね。", "C");
     * for (const m of morphemes) {
     *   console.log(m.surface, m.readingForm, m.partOfSpeech.join("-"));
     * }
     * ```
     * @param {string} text
     * @param {string} mode
     * @returns {any}
     */
    tokenize(text, mode) {
        const ptr0 = passStringToWasm0(text, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passStringToWasm0(mode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        const ret = wasm.tokenizer_tokenize(this.__wbg_ptr, ptr0, len0, ptr1, len1);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
}
if (Symbol.dispose) Tokenizer.prototype[Symbol.dispose] = Tokenizer.prototype.free;

/**
 * Install a panic hook that forwards Rust panics to `console.error` in JS.
 */
function start() {
    wasm.start();
}

function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg_Error_83742b46f01ce22d: function(arg0, arg1) {
            const ret = Error(getStringFromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_String_8564e559799eccda: function(arg0, arg1) {
            const ret = String(arg1);
            const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            const len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
            getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_throw_6ddd609b62940d55: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbg_error_a6fa202b58aa1cd3: function(arg0, arg1) {
            let deferred0_0;
            let deferred0_1;
            try {
                deferred0_0 = arg0;
                deferred0_1 = arg1;
                console.error(getStringFromWasm0(arg0, arg1));
            } finally {
                wasm.__wbindgen_free(deferred0_0, deferred0_1, 1);
            }
        },
        __wbg_new_227d7c05414eb861: function() {
            const ret = new Error();
            return ret;
        },
        __wbg_new_a70fbab9066b301f: function() {
            const ret = new Array();
            return ret;
        },
        __wbg_new_ab79df5bd7c26067: function() {
            const ret = new Object();
            return ret;
        },
        __wbg_set_282384002438957f: function(arg0, arg1, arg2) {
            arg0[arg1 >>> 0] = arg2;
        },
        __wbg_set_6be42768c690e380: function(arg0, arg1, arg2) {
            arg0[arg1] = arg2;
        },
        __wbg_stack_3b0d974bbf31e44f: function(arg0, arg1) {
            const ret = arg1.stack;
            const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            const len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
            getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
        },
        __wbindgen_cast_0000000000000001: function(arg0) {
            // Cast intrinsic for `F64 -> Externref`.
            const ret = arg0;
            return ret;
        },
        __wbindgen_cast_0000000000000002: function(arg0, arg1) {
            // Cast intrinsic for `Ref(String) -> Externref`.
            const ret = getStringFromWasm0(arg0, arg1);
            return ret;
        },
        __wbindgen_cast_0000000000000003: function(arg0) {
            // Cast intrinsic for `U64 -> Externref`.
            const ret = BigInt.asUintN(64, arg0);
            return ret;
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            const offset = table.grow(4);
            table.set(0, undefined);
            table.set(offset + 0, undefined);
            table.set(offset + 1, null);
            table.set(offset + 2, true);
            table.set(offset + 3, false);
        },
    };
    return {
        __proto__: null,
        "./sudachi_wasm_bg.js": import0,
    };
}

const TokenizerFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_tokenizer_free(ptr >>> 0, 1));

let cachedDataViewMemory0 = null;
function getDataViewMemory0() {
    if (cachedDataViewMemory0 === null || cachedDataViewMemory0.buffer.detached === true || (cachedDataViewMemory0.buffer.detached === undefined && cachedDataViewMemory0.buffer !== wasm.memory.buffer)) {
        cachedDataViewMemory0 = new DataView(wasm.memory.buffer);
    }
    return cachedDataViewMemory0;
}

function getStringFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return decodeText(ptr, len);
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function passArray8ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 1, 1) >>> 0;
    getUint8ArrayMemory0().set(arg, ptr / 1);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

function takeFromExternrefTable0(idx) {
    const value = wasm.__wbindgen_externrefs.get(idx);
    wasm.__externref_table_dealloc(idx);
    return value;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(ptr, len) {
    numBytesDecoded += len;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
        cachedTextDecoder.decode();
        numBytesDecoded = len;
    }
    return cachedTextDecoder.decode(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    };
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasm;
function __wbg_finalize_init(instance, module) {
    wasm = instance.exports;
    wasmModule = module;
    cachedDataViewMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = module.ok && expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;


    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        throw new Error('Explicit local WASM bytes required.');
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}



return {init:__wbg_init,Tokenizer};
})();
const __localDictionary=(()=>{
// Cache language assets only. User input and token results are never persisted.
async function loadDictionary(progress,metrics,options={}){
  const base=options.base||new URL('https://memorail.invalid/morphology/'),fetcher=options.fetch||fetch;
  const store=options.storage===undefined?globalThis.caches:options.storage;
  const dictionaryError=code=>Object.assign(new Error(code),{morphologyCode:code});
  const subtle=globalThis.crypto?.subtle;
  if(!options.digest&&!subtle)throw dictionaryError('DIGEST_UNAVAILABLE');
  const digest=options.digest||async function(bytes){return Array.from(new Uint8Array(await subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('');};
  async function get(url,requestOptions){
    const response=await fetcher(url,requestOptions);
    if(!response.ok)throw dictionaryError(`DICTIONARY_HTTP_${response.status}`);
    return response;
  }
  const manifest=await (await get(new URL('dictionary/manifest.json',base),{cache:'no-cache'})).json();
  let cache=null;
  try{cache=await store?.open('memorail-morphology-chunks-v1');}catch(error){metrics.cacheError=error.name;}
  metrics.dictionaryCache=cache?'loading':'unavailable';
  const bytes=new Uint8Array(manifest.rawBytes);let next=0,done=0,last=-1,offset=0,hits=0,writes=0,misses=0,failed=false;
  const offsets=manifest.chunks.map(chunk=>{const start=offset;offset+=chunk.rawBytes;return start;});
  async function unpack(packed,chunk){
    const value=new Uint8Array(await new Response(new Response(packed).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    if(value.length!==chunk.rawBytes||await digest(value)!==chunk.sha256)throw dictionaryError('DICTIONARY_INTEGRITY');
    return value;
  }
  await Promise.all(Array.from({length:6},async()=>{
    while(next<manifest.chunks.length){
      const index=next++,chunk=manifest.chunks[index];
      const key=new URL('dictionary/'+chunk.file+'?sha='+chunk.sha256,base).href;
      let value=null;
      if(cache){
        try{
          const response=await cache.match(key);
          if(response){value=await unpack(await response.arrayBuffer(),chunk);hits++;}
        }catch{try{await cache.delete(key);}catch{}}
      }
      if(!value){
        misses++;
        const packed=await (await get(new URL('dictionary/'+chunk.file,base))).arrayBuffer();
        value=await unpack(packed,chunk);
        if(cache){
          cache.put(key,new Response(packed,{headers:{'Content-Type':'application/octet-stream'}})).then(()=>{
            writes++;
            if(!failed)metrics.dictionaryCache=writes===misses?'saved':'saving';
            metrics.cachedChunks=hits+writes;
            options.onMetrics?.();
          }).catch(error=>{failed=true;metrics.dictionaryCache='write-failed';metrics.cacheError=error.name;options.onMetrics?.();});
        }
      }
      bytes.set(value,offsets[index]);done++;
      const percent=Math.floor(done/manifest.chunks.length*10)*10;
      if(percent!==last){last=percent;progress('解析辞書を準備しています… '+percent+'%');}
    }
  }));
  if(offset!==manifest.rawBytes||await digest(bytes)!==manifest.sha256)throw dictionaryError('DICTIONARY_INTEGRITY');
  metrics.dictionarySource=hits===manifest.chunks.length?'cache':hits?'mixed':'network';
  metrics.cachedChunks=hits+writes;
  if(hits===manifest.chunks.length)metrics.dictionaryCache='hit';
  return bytes;
}

return {loadDictionary};
})();
// Offline Sudachi worker. All files arrive as File values from the operator's
// selected folder, not as file:// fetches or network requests.
// Same dictionary, split mode C and noun filtering as morphological_analysis.py.
let resources=null,ready=null,queue=Promise.resolve();
const metrics={};
const post=(message)=>self.postMessage(message);
function progress(message){post({type:'progress',message});}
function stage(code,run){return Promise.resolve().then(run).catch(error=>{throw Object.assign(new Error(code),{morphologyCode:error?.morphologyCode||code});});}
async function prepare(){
  const started=performance.now();
  if(!resources)throw new Error('Local assets are not supplied.');
  const {files}=resources;
  const {init,Tokenizer}=__localSudachi,{loadDictionary}=__localDictionary;
  // The synthetic URL is only a key passed to our in-memory file reader.
  const dictionary=stage('DICTIONARY_LOAD',()=>loadDictionary(progress,metrics,{
    base:new URL('https://memorail.invalid/morphology/'),storage:null,
    fetch:async url=>{
      const path=new URL(url).pathname.replace(/^\/morphology\//,'');
      return files[path]?new Response(files[path]):new Response('',{status:404});
    }
  }));
  const wasm=stage('SUDACHI_INIT',async()=>init({module_or_path:await files['vendor/sudachi/sudachi_wasm_bg.wasm'].arrayBuffer()}));
  const [bytes]=await Promise.all([dictionary,wasm]);
  progress('読み込んだ辞書で言葉を探しています…');
  const tokenizer=new Tokenizer(bytes);
  metrics.prepareMs=performance.now()-started;
  metrics.dictionarySource='local-files';
  return tokenizer;
}
function ensureReady(){
  if(!ready)ready=stage('ANALYZER_INIT',prepare).catch(error=>{ready=null;throw error;});
  return ready;
}
function analyze(tokenizer,text){
  // Sudachi returns Unicode scalar offsets (Python's string indexing).
  const chars=Array.from(text),output=[];
  let cursor=0;
  for(const token of tokenizer.tokenize(text,'C')){
    const {begin:start,end,partOfSpeech:pos}=token;
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<cursor||end<=start||end>chars.length)throw new Error('Invalid token offsets.');
    if(start>cursor)output.push({text:chars.slice(cursor,start).join(''),word:false});
    output.push({text:chars.slice(start,end).join(''),word:pos[0]==='名詞'&&['固有名詞','普通名詞','数詞'].includes(pos[1])});
    cursor=end;
  }
  if(cursor<chars.length)output.push({text:chars.slice(cursor).join(''),word:false});
  if(output.map(token=>token.text).join('')!==text)throw new Error('Tokenization must preserve the input.');
  return output;
}
self.onmessage=event=>{
  const {id,type,text}=event.data;
  if(type==='setup'){resources=event.data;return;}
  const fail=error=>post({id,type:'error',code:error?.morphologyCode||'ANALYZER_RUN'});
  if(type==='warmup'){ensureReady().then(()=>post({id,type:'ready',metrics})).catch(fail);return;}
  if(type==='analyze')queue=queue.then(async()=>{
    try{
      if(typeof text!=='string')throw new Error('Invalid input.');
      const tokenizer=await ensureReady(),started=performance.now();
      post({id,type:'result',tokens:analyze(tokenizer,text),analyzeMs:performance.now()-started});
    }catch(error){fail(error);}
  });
};
