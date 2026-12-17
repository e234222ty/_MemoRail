(function(){
  'use strict';
  let worker=null,workerPromise=null,workerURLs=[],nextId=0,warmupPromise=null;
  const pending=new Map(),listeners=new Set();
  let state={status:'idle',startedAt:0,readyAt:0,lastAnalyzeMs:0};
  const diagnosis=code=>Object.assign(new Error(code),{morphologyCode:code});
  function failAll(code){
    if(worker)worker.terminate();worker=null;workerPromise=null;warmupPromise=null;state={...state,status:'error'};
    for(const url of workerURLs)URL.revokeObjectURL(url);workerURLs=[];
    for(const request of pending.values()){clearTimeout(request.timeout);request.reject(diagnosis(code));}
    pending.clear();listeners.clear();
  }
  async function createLocalWorker(){
    const files=window.MemoRailLocalFiles;
    const manifest=await files.getFile('morphology/dictionary/manifest.json');
    const metadata=JSON.parse(await manifest.text());
    if(!Array.isArray(metadata.chunks)||!metadata.chunks.length||metadata.chunks.some(chunk=>!/^full-\d{2}\.bin$/.test(chunk.file)))throw new Error('Invalid dictionary manifest.');
    const paths=['vendor/sudachi/sudachi_wasm_bg.wasm',...metadata.chunks.map(chunk=>'dictionary/'+chunk.file)];
    const entries=await Promise.all(paths.map(async path=>[path,await files.getFile('morphology/'+path)]));
    const assets=Object.fromEntries(entries);assets['dictionary/manifest.json']=manifest;
    const source=await files.getFile('morphology/local-worker.js');
    workerURLs=[URL.createObjectURL(new Blob([source],{type:'text/javascript'}))];
    const instance=new Worker(workerURLs[0]);
    instance.postMessage({type:'setup',files:assets});
    return instance;
  }
  function startWorker(){
    if(!workerPromise){
      workerPromise=(async()=>{
        // Retain the original Python-backed analysis on localhost / HTTPS.
        const instance=location.protocol==='file:'?await createLocalWorker():new Worker('morphology/worker.js?v=3',{type:'module'});
        worker=instance;
        instance.onmessage=event=>{
          const message=event.data;
          if(message.type==='metrics'){state={...state,...message.metrics};return;}
          if(message.type==='progress'){for(const listener of listeners)listener(message.message);return;}
          const item=pending.get(message.id);if(!item)return;
          clearTimeout(item.timeout);pending.delete(message.id);
          if(message.type==='ready'){
            state={...state,...message.metrics,status:'ready',readyAt:performance.now()};item.resolve(message.metrics);
          }else if(message.type==='result'){
            state={...state,lastAnalyzeMs:message.analyzeMs};item.resolve(message.tokens);
          }else item.reject(diagnosis(message.code||'ANALYZER_RUN'));
        };
        instance.onerror=event=>{console.warn('Morphology worker error:',event.message||'Worker could not start.');failAll('WORKER_START');};
        return instance;
      })().catch(error=>{console.warn('Morphology startup failed:',error);failAll('WORKER_START');throw diagnosis('WORKER_START');});
    }
    return workerPromise;
  }
  async function request(type,text){
    const instance=await startWorker();
    return new Promise((resolve,reject)=>{
      const id=++nextId,timeout=setTimeout(()=>failAll(type==='warmup'?'PREPARE_TIMEOUT':'ANALYZE_TIMEOUT'),type==='warmup'?300000:30000);
      pending.set(id,{resolve,reject,timeout});instance.postMessage({id,type,...(type==='analyze'?{text}:{})});
    });
  }
  function warmup(onProgress){
    if(onProgress)listeners.add(onProgress);
    if(!warmupPromise){
      state={...state,status:'loading',startedAt:performance.now()};
      warmupPromise=request('warmup').catch(error=>{warmupPromise=null;state={...state,status:'error'};throw error;});
    }
    return onProgress?warmupPromise.finally(()=>listeners.delete(onProgress)):warmupPromise;
  }
  async function analyze(text,onProgress){await warmup(onProgress);return request('analyze',text);}
  window.MemoRailMorphology=Object.freeze({warmup,analyze,get state(){return {...state};}});
})();
