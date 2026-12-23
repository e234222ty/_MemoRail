(function(){
  'use strict';
  const engine=window.MemoRailEngine, config=window.MEMORAIL_JOURNEY, words=window.MemoRailWords;
  const world=document.getElementById('world'), startScreen=document.getElementById('startScreen'), startButton=document.getElementById('startButton');
  const dialog=document.getElementById('experienceDialog'), content=document.getElementById('experienceContent');
  const departureFade=document.getElementById('departureFade');
  const closingScene=document.getElementById('closingScene');
  const closingVideo=document.getElementById('closingVideo');
  const flow=config.steps;
  const progress=document.getElementById('journeyProgress');
  const progressSummary=document.getElementById('journeyProgressSummary');
  const checkpointLabels={start:'スタート',memory:'思い出入力',words:'単語を選ぶ',preview:'プレビュー',outro:'メッセージ'};
  const checkpoints=[{view:'start'},...flow].map(step=>{
    const item=document.createElement('li');
    const label=checkpointLabels[step.view]||step.title||'案内';
    const badge=document.createElement('span');
    badge.className='checkpoint-current';
    badge.textContent='現在地';
    badge.setAttribute('aria-hidden','true');
    const dot=document.createElement('span');
    dot.className='checkpoint-dot';
    dot.setAttribute('aria-hidden','true');
    const name=document.createElement('span');
    name.className='visually-hidden';
    name.textContent=label;
    item.append(badge,dot,name);
    return {item,dot,label};
  });
  document.getElementById('journeyCheckpoints').replaceChildren(...checkpoints.map(({item})=>item));

  function setCheckpointPosition(position) {
    progress.style.setProperty('--checkpoint-position', `${100*(position+.5)/checkpoints.length}%`);
  }

  function showCheckpoint(current, traveling=false) {
    checkpoints.forEach(({item,dot},position)=>{
      const visited=traveling?position<=current:position<current;
      item.dataset.state=!traveling&&position===current?'current':visited?'complete':'upcoming';
      item.classList.toggle('checkpoint-connected',position<current);
      dot.textContent=visited?'✓':'';
      if(!traveling&&position===current)item.setAttribute('aria-current','step');
      else item.removeAttribute('aria-current');
    });
    progressSummary.textContent=current>=0&&!traveling
      ? `旅のチェックポイント ${current+1} / ${checkpoints.length}、${checkpoints[current].label}`
      : '';
    setCheckpointPosition(current);
  }
  const {MIN_SELECTED_WORDS,MAX_SELECTED_WORDS}=words;
  const wordSelectionRange=`${MIN_SELECTED_WORDS}〜${MAX_SELECTED_WORDS}個`;
  let phase='start', index=-1, stepAnchor=0, currentView='', editTrail=[], renderId=0;
  let draft={username:'',text:'',request:''}, registeredAt=null, tokens=[], selected=new Set();
  let previewAR=null,arGenerationBusy=false;
  let analysis={text:'',status:'idle',message:''},analysisId=0;
  let analysisTimer=null,warmupRequested=false,submittedAt=0,readyBeforeSubmit=false;
  let activeAnalysis=null;
  let stopTarget=null;
  const checkpointPositions=[0];
  let markerTarget=null;
  let departureAnimation=null;
  let closingTransition=null;
  let startReveal=null;

  const views={
    guide:`<div class="guide-steps" id="guideNotes"></div>`,
    memory:`<form id="memoryForm" class="memory-form" novalidate>
      <div class="memory-field"><label for="memoryUsername">ユーザーネーム <span class="field-limit">${words.USERNAME_LIMIT}文字以内</span> <span class="field-required">必須</span></label><input id="memoryUsername" name="username" type="text" required autocomplete="off" aria-describedby="usernameError usernameCount"><div class="input-meta"><p id="usernameError" class="form-error" role="alert"></p><span id="usernameCount">0 / ${words.USERNAME_LIMIT}</span></div></div>
      <div class="memory-field"><label for="memoryText">思い出 <span class="field-limit">300文字以内</span> <span class="field-required">必須</span></label><textarea id="memoryText" name="memory" required rows="4" data-character-limit="300" aria-describedby="memoryError memoryCount"></textarea><div class="input-meta"><p id="memoryError" class="form-error" role="alert"></p><span id="memoryCount">0 / 300</span></div></div>
      <div class="memory-field"><label for="memoryRequest">思い出を受け取った人に行ってほしい依頼 <span class="field-limit">50文字以内</span> <span class="field-required">必須</span></label><textarea id="memoryRequest" name="request" required rows="2" data-character-limit="50" aria-describedby="requestError requestCount"></textarea><div class="input-meta"><p id="requestError" class="form-error" role="alert"></p><span id="requestCount">0 / 50</span></div></div>
      </form>`,
    words:`<div class="word-selection-head"><span>${wordSelectionRange}選択</span><span id="selectionCount">0 / ${MAX_SELECTED_WORDS}個</span></div><div id="analysisStatus" role="status"></div><div id="wordChoices" class="word-choices" role="group" aria-label="文章の中から消す単語を${wordSelectionRange}選択"></div><p id="wordError" class="form-error" aria-live="polite"></p><button type="button" id="retryAnalysis" class="text-button" hidden>解析をもう一度試す</button><button type="button" id="editMemory" class="text-button">入力を修正する</button>`,
    preview:`<div class="postcard-wrap"><canvas id="postcardCanvas" width="1749" height="1182" role="img" aria-label="入力した思い出を反映したポストカード"></canvas><p id="postcardStatus" class="postcard-status" role="status">ポストカードを用意しています…</p><button type="button" id="postcardRetry" class="postcard-retry" hidden>もう一度読み込む</button></div><p id="postcardText" class="visually-hidden"></p><div class="card-tools"><button id="editWords" class="text-button" type="button">言葉を選び直す</button></div>`,
    outro:`<div class="receive-instructions"><p>あなたの思い出が誰かに届きました</p><p>メッセージ</p></div><p class="received-note">思い出をのせてくれて、ありがとう。<br>また、次の旅で会いましょう。</p><p id="arRegistrationError" class="form-error" role="alert" hidden></p>`,
    closing:`<div id="receivedPostcardWrap" class="postcard-wrap received-postcard" hidden></div>
      <p id="receivedPostcardStatus" class="received-postcard-status" role="status"></p>
      <p id="closingMessage" class="closing-message"></p>`
  };
  for(let i=0;i<flow.length;i++){
    if(!Object.hasOwn(views,flow[i].view)||flow[i].scene<0||flow[i].scene>3||(i&&flow[i].scene<flow[i-1].scene))throw new Error('案内設定のviewまたはsceneを確認してください。');
  }
  function setPhase(value){
    phase=value;
    world.dataset.phase=value;
    world.classList.toggle('at-start',value==='start');
    if(value==='start'){progress.hidden=false;showCheckpoint(0);}
  }
  function normalize(state){return state.worldX/(state.height/1080);}
  function closeDialog(){if(dialog.open)dialog.close();currentView='';renderId++;}
  function start(){
    if(phase!=='start'||startReveal||!window.MemoRailLocalFiles.isReady||!engine.start())return;
    window.MemoRailTrainAudio?.activate();
    startScreen.hidden=true;index=0;stepAnchor=normalize(engine.state());showCheckpoint(0,true);setPhase('travel');
  }
  function reset(){
    if(arGenerationBusy)return;
    window.MemoRailTrainAudio?.stop();
    previewAR=null;
    delete world.dataset.arState;
    closingTransition?.cancel();
    closingTransition=null;
    startReveal?.cancel();
    startReveal=null;
    setClosingSceneVisible(false);
    if(closingVideo.hasAttribute('src')){
      closingVideo.pause();
      closingVideo.removeAttribute('src');
      closingVideo.load();
    }
    departureAnimation?.cancel();departureAnimation=null;departureFade.style.opacity='';closeDialog();engine.reset();clearTimeout(analysisTimer);analysisTimer=null;draft={username:'',text:'',request:''};registeredAt=null;tokens=[];selected.clear();analysisId++;analysis={text:'',status:'idle',message:''};submittedAt=0;readyBeforeSubmit=false;delete world.dataset.wordTiming;editTrail=[];stopTarget=null;checkpointPositions.length=1;markerTarget=null;index=-1;stepAnchor=0;content.replaceChildren();startScreen.hidden=false;window.MemoRailStartSilhouette?.restore();setPhase('start');startButton.focus({preventScroll:true});}
  function depart() {
    const step=flow[index];
    if(phase!=='travel'||step?.view!=='outro')return;
    setPhase('departing');
    const runUp=600, coverTime=1800;
    const animation=departureFade.animate([
      {opacity:0,offset:0},
      {opacity:0,offset:runUp/(runUp+coverTime),easing:'ease-in-out'},
      {opacity:1,offset:1}
    ],{duration:runUp+coverTime,fill:'forwards'});
    departureAnimation=animation;
    animation.onfinish=()=>{
      if(departureAnimation!==animation)return;
      // フェードの明るい面を残し、夜景と進行表示を覆ったままメッセージを出す。
      departureFade.style.opacity='1';
      animation.cancel();
      departureAnimation=null;
      progress.hidden=true;
      setPhase('panel');
      renderView(step.view,step);
    };
  }
  function setClosingSceneVisible(visible) {
    if(closingScene){
      closingScene.hidden=!visible;
      if(!visible)closingScene.classList.remove('is-playing');
    }else closingVideo.hidden=!visible;
    window.MemoRailStartSilhouette?.updateClosingSlideshow?.();
  }
  function showClosingMessage(event) {
    if (phase !== 'closing-video') return;
    if (event?.type !== 'ended') setClosingSceneVisible(false);
    setPhase('panel');
    renderView('closing', config.closingMessage);
  }
  function playClosingVideo() {
    if (phase !== 'panel') return;
    window.MemoRailTrainAudio?.activate();
    setPhase('closing-transition');
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350;
    const animation = dialog.animate([{opacity: 1}, {opacity: 0}], {
      duration, easing: 'ease-in', fill: 'forwards'
    });
    closingTransition = animation;
    animation.onfinish = () => {
      if (closingTransition !== animation) return;
      closingTransition = null;
      closeDialog();
      animation.cancel();
      setPhase('closing-video');
      setClosingSceneVisible(true);
      const playbackId = renderId;
      closingVideo.play().then(() => {
        if (renderId === playbackId) closingScene?.classList.add('is-playing');
      }, () => {
        if (renderId === playbackId) showClosingMessage();
      });
    };
  }
  function returnToStart() {
    if (phase !== 'panel' || arGenerationBusy) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      reset();
      return;
    }

    setPhase('returning');
    const duration = 600;
    const animation = dialog.animate([{opacity: 1}, {opacity: 0}], {
      duration, easing: 'ease-in-out', fill: 'forwards'
    });
    closingTransition = animation;
    animation.onfinish = () => {
      if (closingTransition !== animation) return;
      reset();
      const reveal = departureFade.animate([{opacity: 1}, {opacity: 0}], {
        duration, easing: 'ease-in-out'
      });
      startReveal = reveal;
      reveal.onfinish = () => {
        if (startReveal === reveal) startReveal = null;
      };
    };
  }
  function next(){closeDialog();editTrail=[];stopTarget=null;markerTarget=null;index++;if(index>=flow.length){reset();return;}stepAnchor=normalize(engine.state());showCheckpoint(index,true);setPhase('travel');engine.resume();}
  function confirm(){
    if(currentView==='memory'){
      const form=document.getElementById('memoryForm');form.dataset.submitted='true';
      const result=updateMemoryForm();
      if(!result.valid){document.getElementById({username:'memoryUsername',text:'memoryText',request:'memoryRequest'}[Object.keys(result.errors)[0]]).focus();return;}
      draft=result.value;if(!registeredAt)registeredAt=new Date().toISOString();const text=draft.text;
      submittedAt=performance.now();readyBeforeSubmit=analysis.text===text&&analysis.status==='ready';
      clearTimeout(analysisTimer);analysisTimer=null;
      if(analysis.text!==text||!['loading','ready'].includes(analysis.status))analyzeMemory(text);
    }
    if(currentView==='words'&&(analysis.status!=='ready'||!words.validSelection(tokens,selected)))return;
    if(editTrail.length){renderView(editTrail.pop(),flow[index]);return;}
    if(currentView==='preview'){
      if(arGenerationBusy||!previewAR)return;
      // The confirmation itself finishes the preview; registration follows
      // during the journey, not in a second preview-screen step.
      generateAR(true);return;
    }
    if(currentView==='outro'){
      if(arGenerationBusy)return;
      if(previewAR&&!previewAR.saved){generateAR(false);return;}
      playClosingVideo();
      return;
    }
    if(currentView==='closing'){
      returnToStart();
      return;
    }
    next();
  }
  function edit(view){editTrail.push(currentView);renderView(view,flow[index]);}
  function renderView(view,step){
    engine.pause();renderId++;currentView=view;
    const subtitle=view==='guide'?(step.description||''):'';
    const restartControl=view==='outro'||view==='closing'?'':'<div class="panel-topline"><button type="button" id="dialogRestart" class="dialog-restart" aria-label="スタート画面へ戻る">スタートへ ↺</button></div>';
    content.innerHTML=`${restartControl}<h2 id="experienceTitle"></h2><p id="experienceSubtitle" class="panel-description"></p><div class="panel-body">${views[view]}</div><div class="panel-actions"><button type="button" id="experienceConfirm" class="confirm-button"></button></div>`;
    const isInputView=view==='memory'||view==='words';
    const viewStep=step.view!==view&&isInputView?(flow.find(item=>item.view===view)||step):step;
    if(view!=='closing')showCheckpoint(flow.indexOf(viewStep)+1);
    const title=viewStep.title;
    const heading=document.getElementById('experienceTitle'),description=document.getElementById('experienceSubtitle');
    heading.textContent=title||'旅の案内';
    heading.hidden=!title;
    description.textContent=subtitle;
    description.hidden=!subtitle;
    document.getElementById('experienceConfirm').textContent=editTrail.length&&!isInputView?'変更を反映する':viewStep.confirmLabel||'次へ進む';
    document.getElementById('experienceConfirm').addEventListener('click',confirm);
    document.getElementById('dialogRestart')?.addEventListener('click',reset);
    dialog.dataset.view=view;
    if(view==='outro'){closingVideo.src=config.closingMessage.video;updateOutroARControls();}
    if(view==='closing')renderReceivedPostcard(step);
    if(view==='guide'){
      (step.notes||[]).forEach((text,i)=>{const item=document.createElement('div');item.className='guide-step';const number=document.createElement('span');number.textContent=String(i+1).padStart(2,'0');const label=document.createElement('p');label.textContent=text;item.append(number,label);document.getElementById('guideNotes').appendChild(item);});
    }
    if(view==='memory'){
      document.getElementById('memoryUsername').value=draft.username;document.getElementById('memoryText').value=draft.text;document.getElementById('memoryRequest').value=draft.request;
      for(const id of ['memoryUsername','memoryText','memoryRequest'])document.getElementById(id).addEventListener('input',updateMemoryForm);
      document.getElementById('memoryText').addEventListener('input',scheduleAnalysis);
      document.getElementById('memoryText').addEventListener('compositionend',scheduleAnalysis);
      updateMemoryForm();
      document.getElementById('memoryForm').addEventListener('submit',event=>{event.preventDefault();confirm();});
    }
    if(view==='words'){
      world.dataset.wordTiming=JSON.stringify({readyBeforeSubmit,submitToPanelMs:performance.now()-submittedAt,readyAtPanel:analysis.status==='ready'});
      document.getElementById('editMemory').addEventListener('click',()=>edit('memory'));
      document.getElementById('retryAnalysis').addEventListener('click',()=>analyzeMemory(draft.text));
      renderWordChoices();
    }
    if(view==='preview'){
      previewAR=null;
      const memory={...draft,text:words.project(tokens,selected),parts:words.postcardParts(tokens,selected),registeredAt,recipientUsername:'',receivedAt:null};
      const canvas=document.getElementById('postcardCanvas');
      document.getElementById('postcardRetry').addEventListener('click',()=>drawPostcard(canvas,memory));
      drawPostcard(canvas,memory);
      document.getElementById('editWords').addEventListener('click',()=>{if(!arGenerationBusy)edit('words');});
    }
    if(!dialog.open)dialog.showModal();
    // 入力画面では、走行キーの文字が入力されないようダイアログの枠にフォーカスする。
    const target=view==='memory'?dialog:document.getElementById('experienceConfirm');
    target.focus({preventScroll:true});
    dialog.scrollTop=0;
  }
  function updateMemoryForm(){
    const fields={username:'memoryUsername',text:'memoryText',request:'memoryRequest'},errors={username:'usernameError',text:'memoryError',request:'requestError'};
    const limits={username:words.USERNAME_LIMIT,text:300,request:50},counters={username:'usernameCount',text:'memoryCount',request:'requestCount'};
    const input=Object.fromEntries(Object.entries(fields).map(([key,id])=>[key,document.getElementById(id).value]));
    const result=words.validateDraft(input),submitted=document.getElementById('memoryForm').dataset.submitted==='true';
    for(const [key,id] of Object.entries(fields)){
      const count=words.characterCount(input[key]),limit=limits[key];
      const message=submitted||count>limit?result.errors[key]||'':'';
      document.getElementById(errors[key]).textContent=message;document.getElementById(id).setAttribute('aria-invalid',String(!!message));
      const counter=document.getElementById(counters[key]);counter.textContent=`${count} / ${limit}`;counter.classList.toggle('over-limit',count>limit);
    }
    return result;
  }
  function scheduleAnalysis(event){
    clearTimeout(analysisTimer);analysisTimer=null;
    const text=document.getElementById('memoryText').value.trim();
    if(analysis.text===text&&['loading','ready'].includes(analysis.status))return;
    analysisId++;tokens=[];selected.clear();analysis={text,status:'idle',message:''};
    if(event?.isComposing||!text||words.characterCount(text)>300)return;
    // Avoid a job for every keystroke, including Japanese IME composition.
    analysisTimer=setTimeout(()=>{analysisTimer=null;analyzeMemory(text);},350);
  }
  function analysisErrorMessage(error){
    const code=error?.morphologyCode;
    if(/^DICTIONARY_HTTP_[0-9]{3}$/.test(code))return `辞書ファイルを取得できませんでした（HTTP ${code.slice(-3)}）。`;
    return {
      DIGEST_UNAVAILABLE:'辞書を検証できません。このページをHTTPSまたはlocalhostで開いてください。',
      DICTIONARY_LOAD:'辞書を読み込めませんでした（DICTIONARY_LOAD）。',
      DICTIONARY_INTEGRITY:'配信された辞書データが一致しません（DICTIONARY_INTEGRITY）。',
      SUDACHI_INIT:'Sudachiの実行環境を起動できませんでした（SUDACHI_INIT）。',
      PYODIDE_INIT:'Pythonの実行環境を起動できませんでした（PYODIDE_INIT）。',
      PYTHON_FILES:'解析用のPythonファイルを取得できませんでした（PYTHON_FILES）。',
      ANALYZER_INIT:'解析エンジンを初期化できませんでした（ANALYZER_INIT）。',
      WORKER_START:'解析用のWorkerを起動できませんでした（WORKER_START）。',
      PREPARE_TIMEOUT:'辞書と実行環境の準備が時間内に完了しませんでした（PREPARE_TIMEOUT）。',
      ANALYZE_TIMEOUT:'文章の解析が時間内に完了しませんでした（ANALYZE_TIMEOUT）。',
      ANALYZER_RUN:'文章の解析中にエラーが発生しました（ANALYZER_RUN）。'
    }[code]||'解析結果を読み込めませんでした（ANALYSIS_RESULT）。';
  }
  async function analyzeMemory(text){
    clearTimeout(analysisTimer);analysisTimer=null;
    if(analysis.text!==text)selected.clear();
    tokens=[];const generation=++analysisId;
    analysis={text,status:'loading',message:'思い出の言葉を探しています…'};
    if(currentView==='words')renderWordChoices();
    try{
      await window.MemoRailMorphology.warmup(message=>{
        if(generation!==analysisId)return;
        analysis.message=message;if(currentView==='words')updateWords();
      });
      // Only the latest draft enters Python after initialization finishes.
      if(generation!==analysisId)return;
      // Keep at most one running job, so edits cannot queue obsolete drafts.
      if(activeAnalysis)await activeAnalysis.catch(()=>{});
      if(generation!==analysisId)return;
      const job=window.MemoRailMorphology.analyze(text);activeAnalysis=job;
      let result;
      try{result=await job;}finally{if(activeAnalysis===job)activeAnalysis=null;}
      if(generation!==analysisId)return;
      tokens=words.checkedAnalysis(text,result);
      const available=new Set(words.choices(tokens).map(t=>t.id));
      selected=new Set([...selected].filter(id=>available.has(id)).slice(0,MAX_SELECTED_WORDS));
      analysis={text,status:'ready',message:''};
      if(currentView==='words')renderWordChoices();
    }catch(error){
      if(generation!==analysisId)return;
      analysis={text,status:'error',message:analysisErrorMessage(error)};
      if(currentView==='words')renderWordChoices();
    }
  }
  function renderWordChoices(){
    const container=document.getElementById('wordChoices');container.replaceChildren();
    if(analysis.status==='ready'){
      const occurrences=new Map();
      for(const token of tokens){
        if(!token.word){container.append(document.createTextNode(token.text));continue;}
        const occurrence=(occurrences.get(token.text)||0)+1;occurrences.set(token.text,occurrence);
        const button=document.createElement('button');button.type='button';button.className='word-toggle';button.textContent=token.text;
        button.dataset.word=token.text;button.dataset.tokenId=token.id;
        button.setAttribute('aria-label',`${token.text}（${occurrence}箇所目）`);
        button.addEventListener('click',()=>{
          if(selected.has(token.id))selected.delete(token.id);else if(selected.size<MAX_SELECTED_WORDS)selected.add(token.id);
          updateWords();
        });container.append(button);
      }
    }else container.textContent=draft.text;
    updateWords();
  }
  function updateWords(){
    const ready=analysis.status==='ready',valid=ready&&words.validSelection(tokens,selected),candidates=words.choices(tokens);
    document.getElementById('selectionCount').textContent=`${selected.size} / ${MAX_SELECTED_WORDS}個`;
    document.getElementById('analysisStatus').textContent=analysis.message;
    document.getElementById('retryAnalysis').hidden=analysis.status!=='error';
    const error=document.getElementById('wordError');
    error.textContent='';
    if(ready&&candidates.length<MIN_SELECTED_WORDS){
      error.textContent=`選べる単語が${MIN_SELECTED_WORDS}個未満です。入力を修正してください。`;
    }else if(ready&&selected.size<MIN_SELECTED_WORDS){
      error.textContent=`消す単語を${MIN_SELECTED_WORDS}個以上選んでください。`;
    }else if(ready&&selected.size===MAX_SELECTED_WORDS){
      error.textContent=`${MAX_SELECTED_WORDS}個選択しました。選び直す場合は、選択を解除してください。`;
    }
    error.classList.toggle('selection-info',valid);
    document.querySelectorAll('#wordChoices .word-toggle').forEach(button=>{
      const pressed=selected.has(button.dataset.tokenId);button.setAttribute('aria-pressed',String(pressed));button.disabled=!pressed&&selected.size>=MAX_SELECTED_WORDS;
    });
    document.getElementById('experienceConfirm').disabled=!valid;
  }
  async function drawPostcard(canvas,memory){
    const version=renderId,status=document.getElementById('postcardStatus'),confirm=document.getElementById('experienceConfirm'),retry=document.getElementById('postcardRetry');
    canvas.setAttribute('aria-busy','true');canvas.hidden=true;confirm.disabled=true;retry.disabled=true;
    status.hidden=false;status.setAttribute('role','status');
    status.textContent='ポストカードを用意しています…';
    try{
      const assets=await window.MemoRailPostcard.load();
      if(version!==renderId||!canvas.isConnected)return;
      const {body}=window.MemoRailPostcard.draw(canvas,memory,assets,words.characters);
      previewAR={canvas,body,memory,result:null,record:null,similarity:null,saved:false,id:null,error:null};
      document.getElementById('postcardText').textContent=window.MemoRailPostcard.describe(memory);
      canvas.hidden=false;canvas.setAttribute('aria-busy','false');confirm.disabled=false;
      if(document.activeElement===retry)confirm.focus({preventScroll:true});
      retry.hidden=true;
      status.hidden=true;
    }catch(error){
      if(version!==renderId||!canvas.isConnected)return;
      console.warn('Postcard rendering failed.',error);
      canvas.setAttribute('aria-busy','false');
      status.setAttribute('role','alert');status.textContent='ポストカードを表示できませんでした。'+(error?.message||'');
      retry.hidden=false;retry.disabled=false;
    }
  }
  function receivedPostcardData(record,receipt){
    const savedParts=record.parts;
    const hasErasedParts=Array.isArray(savedParts)&&
      savedParts.every(part=>typeof part?.text==='string'&&typeof part.erased==='boolean')&&
      savedParts.some(part=>part.erased)&&savedParts.map(part=>part.text).join('')===record.text;
    const maskedText=hasErasedParts
      ? savedParts.filter(part=>!part.erased).map(part=>part.text).join('')
      : record.maskedText;
    // Never use the original body as a fallback when loss of masking data is detected.
    if(typeof maskedText!=='string'||maskedText===record.text)throw new Error('欠けた言葉を反映できません。');
    return {
      username:record.username, request:record.request, registeredAt:record.registeredAt,
      text:maskedText, parts:hasErasedParts?savedParts:undefined,
      recipientUsername:receipt.recipientUsername, receivedAt:receipt.receivedAt
    };
  }
  async function prepareReceivedPostcard(receipt){
    const renderer=window.MemoRailPostcard;
    const [record,assets]=await Promise.all([
      window.MemoRailLocalFiles.readMemory(receipt.sourceMemoryId),renderer.load()
    ]);
    const canvas=document.createElement('canvas');
    canvas.id='receivedPostcard';
    canvas.setAttribute('role','img');
    const {body}=renderer.draw(canvas,receivedPostcardData(record,receipt),assets,words.characters);
    window.MemoRailIssue.drawQr(canvas,assets.clean,receipt.card.url);
    const issued=await window.MemoRailARGenerator.generate(canvas,body);
    return {canvas,png:issued.postcard,mind:issued.mind,overlay:issued.overlay};
  }
  function renderReceivedPostcard(step){
    document.getElementById('closingMessage').textContent=step.text;
    const canvas=previewAR?.receipt?.canvas;
    if(!canvas){
      document.getElementById('experienceTitle').textContent='旅の終わり';
      document.getElementById('receivedPostcardStatus').textContent='今回は受け取れる思い出がありませんでした。';
      return;
    }
    const wrap=document.getElementById('receivedPostcardWrap');
    wrap.replaceChildren(canvas);
    wrap.hidden=false;
  }
  // This screen never presents normal progress or a saved-folder name.
  // Only an actual failure needs an explicit recovery action.
  function updateOutroARControls(){
    if(currentView!=='outro')return;
    const button=document.getElementById('experienceConfirm');
    const error=document.getElementById('arRegistrationError');
    if(!button||!error)return;
    const failed=!!previewAR?.error&&!previewAR.saved&&!arGenerationBusy;
    button.disabled=arGenerationBusy;
    button.textContent=failed?'もう一度試す':(flow[index]?.confirmLabel||'次へ');
    error.hidden=!failed;
    error.textContent=failed
      ? (previewAR.error.code==='MEMORY_SIMILARITY'
        ? '類似する思い出の選出を完了できませんでした。更新ファイルと保存先を確認し、もう一度お試しください。'
        : previewAR.error.code==='MEMORY_PUBLICATION'
          ? previewAR.error.message
          : '登録を完了できませんでした。もう一度お試しください。')
      : '';
  }
  function afterDeparturePaint(){
    // Give the browser a chance to close the preview and display the train
    // before the first expensive operation. A hidden tab resumes on return.
    return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  }
  async function generateAR(fromPreview=false){
    if(arGenerationBusy||!previewAR||previewAR.saved)return;
    const data=previewAR;
    arGenerationBusy=true;
    data.error=null;
    world.dataset.arState='working';
    updateOutroARControls();
    try{
      if(fromPreview)next();
      const local=window.MemoRailLocalFiles;
      // The transition above is synchronous. Check permissions within the
      // same click (user activation), before yielding for background work.
      await local.ensureWritable();
      if(fromPreview)await afterDeparturePaint();
      if(!window.MemoRailARGenerator)throw new Error('AR生成プログラムが読み込まれていません。更新ファイルをご確認ください。');
      if(!data.id)data.id=local.newId();
      // A detached canvas retains its pixels. Keep this journey's exact
      // preview and glyph layout, independent of the newly displayed view.
      // Keep both completed results on retry, and let both jobs settle before leaving the view.
      const [ar, similarity]=await Promise.allSettled([
        data.result??window.MemoRailARGenerator.generate(data.canvas,data.body),
        data.similarity??window.MemoRailSimilarity.select(data.memory.parts.map(part=>part.text).join(''),data.id)
      ]);
      if(ar.status==='fulfilled')data.result=ar.value;
      if(similarity.status==='fulfilled')data.similarity=similarity.value;
      if(ar.status==='rejected')throw ar.reason;
      if(similarity.status==='rejected'){
        const failure=new Error('類似する思い出の選出に失敗しました。',{cause:similarity.reason});
        failure.code='MEMORY_SIMILARITY';
        throw failure;
      }
      if(!data.record){
        data.record=Object.assign(
          window.MemoRailARGenerator.createRecord(data.memory,data.id,data.result),data.similarity
        );
      }
      const match=data.record.similarMemory;
      if(match?.status==='selected'){
        data.receipt??={
          sourceMemoryId:match.memoryId,
          recipientUsername:data.record.username,
          receivedAt:new Date().toISOString(),
          card:window.MemoRailIssue.newCard()
        };
        if(!data.receipt.png){
          Object.assign(data.receipt,await prepareReceivedPostcard(data.receipt));
        }
        if(!data.receipt.published){
          try{
            await window.MemoRailIssue.upload(data.receipt.card,data.receipt.mind,data.receipt.overlay);
          }catch(error){
            const failure=new Error(error.name==='TypeError'||error.name==='TimeoutError'
              ? 'AR用データの配信先に接続できません。通信状況を確認してもう一度お試しください。'
              : error.message,{cause:error});
            failure.code='MEMORY_PUBLICATION';
            throw failure;
          }
          data.receipt.published=true;
          delete data.receipt.mind;
          delete data.receipt.overlay;
        }
        data.record.receivedPostcard={
          file:'received-postcard.png',
          sourceMemoryId:match.memoryId,
          recipientUsername:data.receipt.recipientUsername,
          receivedAt:data.receipt.receivedAt,
          ar:{id:data.receipt.card.id,url:data.receipt.card.url}
        };
      }
      await local.save(data.result,data.id,data.record,data.receipt?.png);
      data.saved=true;
      world.dataset.arState='saved';
      // Keep the exact canvas used to produce the print PNG for the closing screen.
      if(data.receipt)delete data.receipt.png;
      data.canvas=null;data.body=null;data.memory=null;data.result=null;data.record=null;data.similarity=null;
    }catch(error){
      // A collision never overwrites the existing directory; retry with a new ID.
      if(error?.code==='MEMORY_ID_COLLISION'){
        data.id=null;data.record=null;data.similarity=null;data.receipt=null;
      }
      data.error=error;
      world.dataset.arState='error';
      console.error('Memory/AR data generation or storage failed.',error);
    }finally{
      arGenerationBusy=false;
      updateOutroARControls();
    }
  }
  function pageStop(step, origin, width) {
    if(!Number.isFinite(step.stopAt)||!(width>0))return null;
    const first=origin+width*Math.max(0,Math.min(1,step.stopAt));
    // Additional guides in the same season use the following repeated page.
    const minimum=Math.max(origin,stepAnchor+width*.02);
    return first+Math.max(0,Math.ceil((minimum-first)/width))*width;
  }

  function updateTravelTarget(state, step, scale) {
    let target=stopTarget;
    if(target===null&&state.scene===step.scene){
      target=pageStop(step,(state.oddPage?.origin||0)/scale,(state.oddPage?.width||0)/scale)
        ?? Math.max(stepAnchor,state.arrivalWorld/scale)+(step.distance||0);
    }else if(target===null){
      const arrival=state.transitions?.[step.scene-1]?.end;
      if(arrival===undefined)return;
      const platformImage=engine.artwork?.(step.scene,'platform');
      const width=platformImage?.naturalHeight
        ? 1080*platformImage.naturalWidth/platformImage.naturalHeight
        : (state.oddPage?.width||0)/scale;
      target=pageStop(step,arrival/scale,width)
        ?? Math.max(stepAnchor,arrival/scale)+(step.distance||0);
    }
    markerTarget=target;
  }

  function updateTravelMarker(trainPosition, height) {
    if(phase!=='travel'&&phase!=='braking')return;

    // 通過済みの区間は、実際に停車した地点を使って現在地を表示する。
    const position=trainPosition/(height/1080);
    let section=index;
    while(section>0&&position<checkpointPositions[section])section--;

    const start=checkpointPositions[section];
    const end=section<index?checkpointPositions[section+1]:markerTarget;
    const fraction=end>start?Math.max(0,Math.min(1,(position-start)/(end-start))):0;
    setCheckpointPosition(section+fraction);
  }

  function update(_now,state){
    startButton.disabled=!state.ready||!window.MemoRailLocalFiles.isReady;
    if(state.ready&&window.MemoRailLocalFiles.isReady&&!warmupRequested){
      warmupRequested=true;
      window.MemoRailMorphology.warmup().catch(()=>{});
    }
    const wasBraking=phase==='braking';
    if(phase==='travel'&&flow[index]){
      const step=flow[index];
      if(state.requestedScene<step.scene){if(!state.inTransit)engine.travelTo(step.scene);}
      else if(!state.inTransit&&state.scene===step.scene){
        const scale=state.height/1080,stopDistance=(state.brakingDistance||0)/scale;
        const page=state.oddPage,pageWidth=(page?.width||0)/scale;
        const usePage=Number.isFinite(step.stopAt)&&pageWidth>0;
        if(usePage&&stopTarget===null){
          stopTarget=pageStop(step,page.origin/scale,pageWidth);
        }
        const threshold=usePage?stopTarget:Math.max(stepAnchor,state.arrivalWorld/scale)+(step.distance||0);
        if(step.view==='outro'){
          stopTarget=threshold;
          window.MemoRailStartSilhouette?.prepareNight?.(threshold,state.worldX,scale);
        }
        // Speed drops before each movement tick. Use the lower estimate at
        // the tile boundary so the train does not stop just short of it.
        const approach=usePage&&step.stopAt===1
          ? Math.max(0,stopDistance-state.speed/(2*scale))
          : stopDistance;
        if(step.view!=='outro'&&state.speed>=0&&normalize(state)+approach>=threshold){
          engine.brake();setPhase('braking');
        }
      }
    }
    if((phase==='travel'||phase==='braking')&&flow[index]){
      updateTravelTarget(state,flow[index],state.height/1080);
    }
    if(wasBraking&&phase==='braking'&&Math.abs(state.speed||0)<0.001){
      const step=flow[index];
      checkpointPositions[index+1]=state.trainPosition/(state.height/1080);
      setPhase('panel');
      renderView(step.view,step);
    }
    world.dataset.experience=JSON.stringify({phase,index,view:currentView,stepId:flow[index]?.id||null,selectedCount:selected.size,hasDraft:!!draft.text,stopWorld:stopTarget===null?null:stopTarget*(state.height/1080)});
    world.dataset.morphology=JSON.stringify({...window.MemoRailMorphology.state,analysisStatus:analysis.status});
  }
  startButton.addEventListener('click',start);
  document.getElementById('resetButton').addEventListener('click',reset);
  document.getElementById('logo').addEventListener('click',event=>{event.preventDefault();reset();});
  dialog.addEventListener('cancel',event=>event.preventDefault());
  closingVideo.addEventListener('ended',showClosingMessage);
  closingVideo.addEventListener('error',showClosingMessage);
  function closingTrainSpeedRatio() {
    if (closingVideo.paused || closingVideo.ended || closingVideo.readyState < 3) return 0;
    // last_fade.mp4: the train approaches, then reaches the platform at 3.84s.
    const approachStart = 0.65, brakeStart = 2.9, stoppedAt = 3.84;
    const elapsed = closingVideo.currentTime;
    const approach = (elapsed - approachStart) / (brakeStart - approachStart);
    const braking = (stoppedAt - elapsed) / (stoppedAt - brakeStart);
    return 0.64 * Math.max(0, Math.min(approach, braking));
  }
  window.MemoRailExperience=Object.freeze({
    get closingTrainSpeedRatio(){return closingTrainSpeedRatio();},
    get phase(){return phase;},
    get departureTarget(){return phase==='travel'&&flow[index]?.view==='outro'?stopTarget:null;},
    start,reset,update,updateTravelMarker,depart
  });
  setPhase('start');
})();
