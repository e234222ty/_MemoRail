// MemoRail AR generation only. Uses the operator-selected local folder. No QR or network registration.
(function(root){
  'use strict';
  const overlayColor='#c92323';
  let compilerModule;
  const toBlob=canvas=>new Promise((resolve,reject)=>canvas.toBlob(
    blob=>blob?resolve(blob):reject(new Error('PNG画像の生成に失敗しました。')), 'image/png'));
  async function localCompiler(){
    // All MindAR modules are read via File handles and imported as Blob URLs.
    // Rewrite just the relative module specifiers for this one local import.
    const file=path=>root.MemoRailLocalFiles.getFile('vendor/mindar/'+path);
    const [ui,controller,entry]=await Promise.all([
      file('ui-fBadYuor.js'),file('controller-mGt1s8dJ.js'),file('mindar-image.prod.js')
    ]);
    const urls=[];
    const make=source=>{const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));urls.push(url);return url;};
    try{
      const uiURL=make(ui);
      const controllerURL=make((await controller.text()).replaceAll('"./ui-fBadYuor.js"',JSON.stringify(uiURL)));
      const entryURL=make((await entry.text()).replaceAll('"./ui-fBadYuor.js"',JSON.stringify(uiURL)).replaceAll('"./controller-mGt1s8dJ.js"',JSON.stringify(controllerURL)));
      return await import(entryURL);
    }finally{for(const url of urls)URL.revokeObjectURL(url);}
  }
  async function compile(targetBlob,progress){
    if(!compilerModule)compilerModule=localCompiler()
      .catch(error=>{compilerModule=null;throw new Error('MindARライブラリが読み込めません。vendor/mindar フォルダを確認してください。',{cause:error});});
    const {Compiler}=await compilerModule;
    if(typeof Compiler!=='function')throw new Error('MindARコンパイラーを起動できませんでした。');
    const url=URL.createObjectURL(targetBlob),image=new Image();
    try{
      image.src=url;
      await image.decode();
      const compiler=new Compiler();
      await compiler.compileImageTargets([image],n=>progress(Math.max(0,Math.min(100,Number(n)||0))));
      const data=await compiler.exportData();
      if(!data?.byteLength)throw new Error('MindAR認識データが空です。');
      return new Blob([data],{type:'application/octet-stream'});
    }finally{URL.revokeObjectURL(url);}
  }
  async function generate(canvas,body,progress=()=>{}){
    const renderer=root.MemoRailPostcard;
    const target=renderer.cropTarget(canvas);
    const overlay=renderer.drawOverlay(body,overlayColor);
    progress('AR用の透過画像を生成しています…');
    const [targetBlob,overlayBlob]=await Promise.all([toBlob(target),toBlob(overlay)]);
    progress('MindAR認識データを生成しています… 0%');
    const mindBlob=await compile(targetBlob,n=>progress('MindAR認識データを生成しています… '+Math.round(n)+'%'));
    return {mind:mindBlob,overlay:overlayBlob,width:target.width,height:target.height};
  }
  root.MemoRailARGenerator=Object.freeze({generate});
})(window);
