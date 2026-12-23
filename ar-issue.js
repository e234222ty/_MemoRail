(function(root){
  'use strict';

  const origin='https://memorail-postcard-ar.kit-kudoken-7479.chatgpt.site';
  const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
  const paper={x:1469,y:947,width:139,height:140};
  const qr={x:1474,y:956,size:120};
  const link=document.getElementById('arPairLink');
  const status=document.getElementById('arPairStatus');
  const chooseFolder=document.getElementById('localChooseFolder');
  const storageKey='ar-registration';
  const authorizationScheme='MemoRail-Registered-PC';
  let database;
  let approving=false;
  let token='';
  let challenge='';
  let deadline=0;
  let timer;
  let approved=false;

  function randomId(byteCount){
    const bytes=crypto.getRandomValues(new Uint8Array(byteCount));
    return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  }

  function newCard(){
    const id=randomId(16);
    return {id,url:`${origin}/v/${id}`};
  }

  function openDatabase(){
    if(!database){
      database=new Promise((resolve,reject)=>{
        const request=indexedDB.open('MemoRail-exhibition',1);
        request.onupgradeneeded=()=>request.result.createObjectStore('device');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      }).catch(error=>{database=null;throw error;});
    }
    return database;
  }

  async function accessDevice(mode,value){
    const db=await openDatabase();
    return new Promise((resolve,reject)=>{
      const transaction=db.transaction('device',mode);
      const store=transaction.objectStore('device');
      const request=mode==='readonly'?store.get(storageKey):store.put(value,storageKey);
      transaction.oncomplete=()=>resolve(request.result);
      transaction.onerror=transaction.onabort=()=>reject(transaction.error||request.error);
    });
  }

  function showApproved(stored){
    clearTimeout(timer);
    approved=true;
    status.textContent=stored
      ? 'この展示PCは登録済みです。フォルダを選択できます。'
      : '認証しました。このブラウザに設定を保存できなかったため、次回の起動時は再認証が必要です。';
    link.hidden=true;
    chooseFolder.disabled=false;
  }

  async function checkApproval(){
    const response=await fetch(`${origin}/api/pairing`,{
      credentials:'omit',
      headers:{Authorization:`${authorizationScheme} ${token}`},
      signal:AbortSignal.timeout(7000)
    });
    if(response.status!==204&&response.status!==202)throw new Error('Could not check device registration.');
    return response.status===204;
  }

  async function prepareApproval(prefix=''){
    clearTimeout(timer);
    approved=false;
    chooseFolder.disabled=true;
    link.hidden=true;
    token=randomId(32);
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
    challenge=Array.from(hash,byte=>byte.toString(16).padStart(2,'0')).join('');
    link.href=`${origin}/operator/register?ref=${challenge}`;
    status.textContent=`${prefix}確認番号 ${challenge.slice(0,6).toUpperCase()}。認証ページで番号を確認してください。`;
    link.hidden=false;
  }

  async function waitForApproval(){
    if(approving||approved)return;
    approving=true;
    try{
      if(await checkApproval()){
        let stored=false;
        try{
          await accessDevice('readwrite',token);
          stored=true;
        }catch{}
        showApproved(stored);
        return;
      }
    }catch{}finally{approving=false;}
    if(Date.now()>=deadline){
      await prepareApproval('認証が確認できませんでした。もう一度お試しください。');
      return;
    }
    timer=setTimeout(waitForApproval,2000);
  }

  link.addEventListener('click',()=>{
    clearTimeout(timer);
    deadline=Date.now()+5*60*1000;
    status.textContent=`認証を待っています。確認番号 ${challenge.slice(0,6).toUpperCase()}`;
    timer=setTimeout(waitForApproval,1000);
  });

  async function initializeApproval(){
    try{token=await accessDevice('readonly');}catch{}
    if(tokenPattern.test(token||'')){
      try{
        if(await checkApproval()){showApproved(true);return;}
      }catch{
        status.textContent='登録の確認先に接続できません。通信を確認してMemoRailを再読み込みしてください。';
        return;
      }
    }
    await prepareApproval();
  }

  initializeApproval().catch(()=>{
    status.textContent='このブラウザでは認証を準備できませんでした。ChromeまたはEdgeで開き直してください。';
  });

  function blendPaper(ctx,template){
    const tile=document.createElement('canvas');
    tile.width=paper.width;
    tile.height=paper.height;
    const patch=tile.getContext('2d');
    patch.drawImage(template,1255,paper.y,paper.width,paper.height,0,0,paper.width,paper.height);
    const texture=patch.getImageData(0,0,paper.width,paper.height).data;
    const result=ctx.getImageData(paper.x,paper.y,paper.width,paper.height);
    const pixels=result.data;
    const oldMean=[0,0,0], sampleMean=[0,0,0];
    let lightCount=0;
    for(let i=0;i<pixels.length;i+=4){
      for(let c=0;c<3;c++)sampleMean[c]+=texture[i+c];
      if(Math.min(pixels[i],pixels[i+1],pixels[i+2])>=210){
        for(let c=0;c<3;c++)oldMean[c]+=pixels[i+c];
        lightCount++;
      }
    }
    const patchCount=pixels.length/4;
    const offset=oldMean.map((value,c)=>lightCount?value/lightCount-sampleMean[c]/patchCount:0);
    for(let y=0;y<paper.height;y++){
      for(let x=0;x<paper.width;x++){
        const i=(y*paper.width+x)*4;
        const hasInk=Math.min(pixels[i],pixels[i+1],pixels[i+2])<210;
        const edge=Math.min(x,y,paper.width-1-x,paper.height-1-y);
        const blend=hasInk?1:Math.min(1,edge/8);
        for(let c=0;c<3;c++)pixels[i+c]=pixels[i+c]*(1-blend)+(texture[i+c]+offset[c])*blend;
      }
    }
    ctx.putImageData(result,paper.x,paper.y);
  }

  function drawQr(canvas,template,url){
    const code=root.qrcode(0,'M');
    code.addData(url);
    code.make();
    const count=code.getModuleCount();
    const quiet=Math.ceil(4*qr.size/count);
    if(count>40||qr.x+qr.size+quiet>1610)throw new Error('QRコードのURLが長すぎます。');
    const ctx=canvas.getContext('2d');
    blendPaper(ctx,template);
    const edge=index=>Math.round(index*qr.size/count);
    ctx.fillStyle='#151515';
    for(let row=0;row<count;row++){
      for(let col=0;col<count;col++){
        if(code.isDark(row,col))ctx.fillRect(qr.x+edge(col),qr.y+edge(row),edge(col+1)-edge(col),edge(row+1)-edge(row));
      }
    }
  }

  async function upload(card,mind,overlay){
    if(!approved)throw new Error('展示PCの認証を完了してください。');
    const payload=new FormData();
    payload.set('marker',mind,'marker.mind');
    payload.set('overlay',overlay,'overlay.png');
    const response=await fetch(`${origin}/api/cards/${card.id}`,{
      method:'PUT',body:payload,credentials:'omit',
      headers:{Authorization:`${authorizationScheme} ${token}`},
      signal:AbortSignal.timeout(30000)
    });
    if(!response.ok){
      if(response.status===401||response.status===403)throw new Error('展示PCの登録を確認できません。MemoRailを開き直して認証してください。');
      throw new Error('AR用データを配信できませんでした。通信状況を確認してください。');
    }
  }

  root.MemoRailIssue=Object.freeze({get isAuthorized(){return approved;},newCard,drawQr,upload});
})(window);
