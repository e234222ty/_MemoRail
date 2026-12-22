// Local folder access for double-clicking index.html in Chrome / Edge.
// Only the folder explicitly chosen by the operator is accessed.
(function(root){
  'use strict';
  let directory=null,output=null,ready=false;
  const unfinished=new Set();
  const memoryIdPattern=/^memory_\d{8}_\d{6}_[0-9a-f]{16}$/;
  const dialog=document.getElementById('localSetup'),button=document.getElementById('localChooseFolder'),status=document.getElementById('localSetupStatus');
  async function fileAt(folder,path){
    const parts=path.split('/');
    if(parts.some(part=>!part||part==='.'||part==='..'||part.includes('\\')))throw new Error('ファイル名が正しくありません。');
    let current=folder;
    for(const part of parts.slice(0,-1))current=await current.getDirectoryHandle(part);
    return (await current.getFileHandle(parts.at(-1))).getFile();
  }
  function getFile(path){
    if(!ready||!directory)throw new Error('MemoRailフォルダを先に選択してください。');
    return fileAt(directory,path).catch(error=>{throw new Error('ファイルを読み込めません：'+path,{cause:error});});
  }
  async function font(folder,family,path,local){
    const add=async source=>{
      const face=new FontFace(family,source,{style:'normal',weight:'400'});
      await face.load();document.fonts.add(face);return true;
    };
    try{return await add(await (await fileAt(folder,path)).arrayBuffer());}
    catch(error){
      if(local){try{return await add(local);}catch{}}
      console.warn('Font not available:',family,error?.name);
      return false;
    }
  }
  async function chooseFolder(){
    if(typeof root.showDirectoryPicker!=='function'){
      status.textContent='対応ブラウザ（Chrome または Microsoft Edge）で index.html を開いてください。';return;
    }
    try{
      root.MemoRailIssue.configure(document.getElementById('arIssueKey').value);
    }catch(error){
      status.textContent=error.message;
      document.getElementById('arIssueKey').focus();
      return;
    }
    try{
      // The picker must be invoked directly by the click, before any await.
      const selected=await root.showDirectoryPicker({mode:'readwrite',id:'memorail-study'});
      button.disabled=true;status.textContent='フォルダを確認しています…';
      for(const path of ['index.html','local-files.js','morphology/dictionary/manifest.json','morphology/local-worker.js','postcard/ticket-illustrator.png','vendor/mindar/mindar-image.prod.js'])await fileAt(selected,path);
      const destination=await selected.getDirectoryHandle('memories',{create:true});
      status.textContent='フォントを準備しています…';
      await Promise.all([
        font(selected,'MemoRail Hand','fonts/KleeOne-Regular.woff'),
        font(selected,'MemoRail Charifont','fonts/Charifont.otf','local("Charifont Regular"), local("Charifont-Regular"), local("Charifont")'),
        font(selected,'MemoRail Kinkakuji','fonts/Kinkakuji-Normal.woff2','local("Kinkakuji-Normal")'),
        font(selected,'Cutive Mono','fonts/cutive-mono-latin-400-normal.woff')
      ]);
      directory=selected;output=destination;ready=true;
      document.getElementById('arIssueKey').value='';
      dialog.close();
    }catch(error){
      console.warn('Local folder setup failed:',error?.name);
      status.textContent=error?.name==='AbortError'?'フォルダ選択がキャンセルされました。もう一度選択してください。':'MemoRail本体のフォルダを選び、読み書きを許可してください。更新ファイルと保存先も確認してください。';
    }finally{button.disabled=false;}
  }
  function newId(){
    const now=new Date(),pad=n=>String(n).padStart(2,'0');
    const stamp=now.getFullYear()+pad(now.getMonth()+1)+pad(now.getDate())+'_'+pad(now.getHours())+pad(now.getMinutes())+pad(now.getSeconds());
    const random=Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>n.toString(16).padStart(2,'0')).join('');
    return 'memory_'+stamp+'_'+random;
  }
  async function ensureWritable(){
    if(!ready)throw new Error('保存先のフォルダが選択されていません。');
    if(typeof directory.queryPermission==='function'&&await directory.queryPermission({mode:'readwrite'})!=='granted'){
      if(await directory.requestPermission({mode:'readwrite'})!=='granted')throw new Error('フォルダへの書き込みを許可してください。');
    }
  }
  async function writeFile(folder,name,blob){
    if(!(blob instanceof Blob)||!blob.size)throw new Error('保存するデータがありません。');
    const handle=await folder.getFileHandle(name,{create:true}),writer=await handle.createWritable();
    try{await writer.write(blob);await writer.close();}
    catch(error){try{await writer.abort();}catch{}throw error;}
    const saved=await handle.getFile();
    if(saved.size!==blob.size)throw new Error('保存されたデータの容量が一致しません。');
  }
  async function save(result,id,record,receivedPostcard){
    if(!ready||!output)throw new Error('保存先のフォルダが選択されていません。');
    if(!memoryIdPattern.test(id)||record?.id!==id)throw new Error('思い出の保存IDが正しくありません。');
    const files=[
      ['postcard.png',result.postcard],
      ['marker.mind',result.mind],
      ['overlay.png',result.overlay]
    ];
    if(receivedPostcard!==undefined)files.push(['received-postcard.png',receivedPostcard]);
    files.push(['memory.json',new Blob([JSON.stringify(record,null,2)+'\n'],{type:'application/json;charset=utf-8'})]);
    if(files.some(([,blob])=>!(blob instanceof Blob)||!blob.size))throw new Error('保存するデータがありません。');
    // Never overwrite a memory from a previous experience. Only a failed
    // attempt owned by this session can reuse its directory for retry.
    if(!unfinished.has(id)){
      try{
        await output.getDirectoryHandle(id);
        const collision=new Error('同じ保存IDが既に存在します。再試行してください。');
        collision.code='MEMORY_ID_COLLISION';throw collision;
      }catch(error){if(error?.name!=='NotFoundError')throw error;}
    }
    const folder=await output.getDirectoryHandle(id,{create:true});
    unfinished.add(id);
    try{
      // Write the JSON after all images and AR data to mark a complete registration.
      // Clear any JSON left by an interrupted cleanup before retrying.
      try{await folder.removeEntry('memory.json');}catch(error){if(error?.name!=='NotFoundError')throw error;}
      for(const [name,blob] of files)await writeFile(folder,name,blob);
      unfinished.delete(id);
    }catch(error){
      // Do not touch any other memory directory, even on write failure.
      try{await output.removeEntry(id,{recursive:true});unfinished.delete(id);}catch{
        // If directory cleanup fails, at least invalidate the completion marker.
        try{await folder.removeEntry('memory.json');}catch{}
      }
      throw new Error('PCへの保存に失敗しました。書き込み許可・空き容量を確認し、もう一度保存してください。',{cause:error});
    }
    return 'memories/'+id;
  }
  async function readMemoryRecord(folder,id){
    // memory.json is written last by save() and marks a completed registration.
    const file=await (await folder.getFileHandle('memory.json')).getFile();
    const record=JSON.parse(await file.text());
    return record?.id===id&&typeof record.text==='string'&&record.text.trim()?record:null;
  }
  async function readMemory(id){
    if(!ready||!output)throw new Error('保存先のフォルダが選択されていません。');
    if(!memoryIdPattern.test(id)||unfinished.has(id))throw new Error('思い出の保存IDが正しくありません。');
    const record=await readMemoryRecord(await output.getDirectoryHandle(id),id);
    if(!record)throw new Error('思い出の保存データが正しくありません。');
    return record;
  }
  async function listMemoryCandidates(excludedId){
    if(!ready||!output)throw new Error('保存先のフォルダが選択されていません。');
    const records=[];
    for await(const [id,folder] of output.entries()){
      if(folder.kind!=='directory'||id===excludedId||unfinished.has(id)||!memoryIdPattern.test(id))continue;
      try{
        const record=await readMemoryRecord(folder,id);
        if(record){
          records.push({id,text:record.text,embedding:record.embedding,eventEmbedding:record.eventEmbedding});
        }
      }catch(error){
        if(error?.name!=='NotFoundError'&&error?.name!=='TypeMismatchError'&&!(error instanceof SyntaxError))throw error;
      }
    }
    return records;
  }
  const api={get isReady(){return ready;},getFile,newId,ensureWritable,save,readMemory,listMemoryCandidates};
  root.MemoRailLocalFiles=Object.freeze(api);
  button.addEventListener('click',chooseFolder);
  dialog.addEventListener('cancel',event=>event.preventDefault());
  dialog.showModal();
})(window);
