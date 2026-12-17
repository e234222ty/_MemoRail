// Local folder access for double-clicking index.html in Chrome / Edge.
// Only the folder explicitly chosen by the operator is accessed.
(function(root){
  'use strict';
  let directory=null,output=null,ready=false;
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
      // The picker must be invoked directly by the click, before any await.
      const selected=await root.showDirectoryPicker({mode:'readwrite',id:'memorail-study'});
      button.disabled=true;status.textContent='フォルダを確認しています…';
      for(const path of ['index.html','local-files.js','morphology/dictionary/manifest.json','morphology/local-worker.js','postcard/ticket-illustrator.png','vendor/mindar/mindar-image.prod.js'])await fileAt(selected,path);
      const destination=await selected.getDirectoryHandle('ar_output',{create:true});
      status.textContent='フォントを準備しています…';
      await Promise.all([
        font(selected,'MemoRail Hand','fonts/KleeOne-Regular.woff'),
        font(selected,'MemoRail Charifont','fonts/Charifont.otf','local("Charifont Regular"), local("Charifont-Regular"), local("Charifont")'),
        font(selected,'MemoRail Kinkakuji','fonts/Kinkakuji-Normal.woff2','local("Kinkakuji-Normal")'),
        font(selected,'Cutive Mono','fonts/cutive-mono-latin-400-normal.woff')
      ]);
      directory=selected;output=destination;ready=true;dialog.close();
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
  async function save(result,id){
    if(!ready||!output)throw new Error('保存先のフォルダが選択されていません。');
    if(!/^memory_\d{8}_\d{6}_[0-9a-f]{16}$/.test(id))throw new Error('思い出の保存IDが正しくありません。');
    const folder=await output.getDirectoryHandle(id,{create:true});
    try{
      await writeFile(folder,'marker.mind',result.mind);
      await writeFile(folder,'overlay.png',result.overlay);
    }catch(error){
      // The folder ID is exclusive to this attempt. Try to clean up any incomplete pair.
      try{await output.removeEntry(id,{recursive:true});}catch{}
      throw new Error('PCへの保存に失敗しました。書き込み許可・空き容量を確認し、もう一度保存してください。',{cause:error});
    }
    return 'ar_output/'+id;
  }
  const api={get isReady(){return ready;},getFile,newId,ensureWritable,save};
  root.MemoRailLocalFiles=Object.freeze(api);
  button.addEventListener('click',chooseFolder);
  dialog.addEventListener('cancel',event=>event.preventDefault());
  dialog.showModal();
})(window);
