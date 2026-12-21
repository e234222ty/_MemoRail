(function(root){
  'use strict';
  const WIDTH=1749,HEIGHT=1182;
  // Coordinates are PDF points from Postcard0.ai, with y measured from the top.
  const scale=WIDTH/419.528;
  const hand='"MemoRail Charifont", "MemoRail Hand", serif';
  const gold='"MemoRail Kinkakuji", sans-serif';
  function field(x,y,width,size,extra={}){
    return {x:x*scale,y:y*scale,width:width*scale,size:size*scale,...extra};
  }
  const boxes={
    sender:field(52.5903,53.6945,133.0237,18.124,{stretch:17.6284/18.124}),
    recipient:field(233.9248,53.6486,133.0622,18,{stretch:17.5082/18}),
    departure:field(79.8589,69.6188,78.5191,8.049,{stretch:7.9124/8.049}),
    arrival:field(259.7778,70.2116,78.5212,8.7271,{stretch:8.1259/8.7271}),
    body:field(39.4868,89.132,380.0138-39.4868,11,{lineHeight:13.2*scale,rows:10}),
    // Match the inset from the left frame at the QR divider as well.
    request:field(36.6323,(224.5946+263.6225)/2,339.1584-36.6323-(36.6323-20.8701),14,{
      top:224.5946*scale,bottom:263.6225*scale
    })
  };
  // This entire region is copied 1:1 from the supplied image, never generated.
  const qr={x:1415,y:937,width:220,height:158};
  // Exclude the top fields that will change when the card is received.
  const target=Object.freeze({x:0,y:306,width:WIDTH,height:HEIGHT-306});
  const dateFormatter=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'numeric',day:'numeric'});
  function dateLabel(value,suffix=''){
    if(value==null||value==='')return '';
    const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';
    const parts=Object.fromEntries(dateFormatter.formatToParts(date).map(part=>[part.type,part.value]));
    return `${parts.year}年${parts.month}月${parts.day}日${suffix}`;
  }
  function describe(memory){
    return `思い出の持ち主：${memory.username}。受取人：${memory.recipientUsername||'未定'}。出発日：${dateLabel(memory.registeredAt)||'未登録'}。到着日：${dateLabel(memory.receivedAt)||'未受取'}。思い出：${memory.text}。受け取った人への依頼：${memory.request}`;
  }
  function bodyLines(ctx,source,box,size,keepBreaks){
    const lines=[];
    let row=[],advance=0;
    ctx.font=`${size}px ${hand}`;
    function finishLine(justify){
      // Illustrator justifies wrapped rows and leaves paragraph endings flush left.
      const gap=justify&&row.length>1?(box.width-advance)/(row.length-1):0;
      lines.push(row.map((glyph,i)=>({...glyph,advance:glyph.advance+i*gap})));
      row=[];
      advance=0;
    }
    for(const item of source){
      if(item.text==='\n'&&keepBreaks){finishLine(false);continue;}
      const text=item.text==='\n'?' ':item.text;
      const width=ctx.measureText(text).width;
      if(advance+width>box.width&&row.length)finishLine(true);
      row.push({...item,text,advance});
      advance+=width;
    }
    finishLine(false);
    return lines;
  }
  function layoutBody(ctx,memory,characters=Array.from){
    const parts=memory.parts||[{text:memory.text,erased:false}],source=[],ranges=[];let raw='',newline=false;
    for(const part of parts){const start=raw.length;raw+=part.text;if(part.erased)ranges.push([start,raw.length]);}
    let rawOffset=0;
    for(const text of characters(raw)){
      const start=rawOffset;rawOffset+=text.length;
      if(/^(\r?\n)+$/.test(text)){if(!newline)source.push({text:'\n',erased:false});newline=true;}
      else{source.push({text,erased:ranges.some(([a,b])=>a<rawOffset&&b>start)});newline=false;}
    }
    const box=boxes.body;
    let size=box.size,lineHeight=box.lineHeight;
    let rows=bodyLines(ctx,source,box,size,true);
    // Compact paragraph breaks only when needed to keep the artwork's text area.
    if(rows.length>box.rows)rows=bodyLines(ctx,source,box,size,false);
    while(rows.length*lineHeight>box.rows*box.lineHeight){
      size*=.96;
      lineHeight=box.lineHeight*size/box.size;
      rows=bodyLines(ctx,source,box,size,false);
    }
    const glyphs=rows.flatMap((row,i)=>row.map(({advance,...glyph})=>({
      ...glyph,x:box.x+advance,y:box.y+i*lineHeight
    })));
    return {lines:rows.map(row=>row.map(item=>item.text).join('')),size,lineHeight,glyphs,
      erased:glyphs.filter(char=>char.erased).length};
  }
  function drawRequest(ctx,value,characters){
    const box=boxes.request;
    const text=String(value||'').replace(/\s*\r?\n\s*/g,' ').trim();
    if(!text)return {size:box.size,lines:[]};

    const glyphs=characters(text);
    const maxHeight=box.bottom-box.top-6*scale;
    function fit(startSize){
      // Rewrap at each size so a long request can fit on two lines at full glyph proportions.
      for(let size=startSize;;size-=Math.min(.1*scale,size/2)){
        ctx.font=`${size}px ${hand}`;
        const lines=[];
        let line='';
        for(const glyph of glyphs){
          if(line&&ctx.measureText(line+glyph).width>box.width){
            lines.push(line.trimEnd());
            line=glyph.trimStart();
          }else{
            line+=line?glyph:glyph.trimStart();
          }
        }
        if(line)lines.push(line);
        if(lines.length>2)continue;

        const lineHeight=size*1.2;
        const metrics=lines.map(line=>ctx.measureText(line));
        if(metrics.some(metric=>metric.width>box.width||metric.actualBoundingBoxRight>box.width))continue;
        // Center the visible ink bounds of the whole block between the rules.
        const top=Math.min(...metrics.map((metric,i)=>i*lineHeight-metric.actualBoundingBoxAscent));
        const bottom=Math.max(...metrics.map((metric,i)=>i*lineHeight+metric.actualBoundingBoxDescent));
        if(bottom-top>maxHeight)continue;

        const baseline=box.y-(top+bottom)/2;
        return {size,lines,baseline,lineHeight};
      }
    }

    // Apply the same slight reduction to both short and auto-fitted requests.
    const {size:fittedSize}=fit(box.size);
    const {size,lines,baseline,lineHeight}=fit(fittedSize*.96);
    lines.forEach((line,i)=>ctx.fillText(line,box.x,baseline+i*lineHeight));
    return {size,lines};
  }
  function drawGold(ctx,value,box,characters,spread=false){
    const text=String(value||'').replace(/\s*\r?\n\s*/g,' ');
    if(!text)return;
    ctx.font=`${box.size}px ${gold}`;
    ctx.save();
    ctx.translate(box.x,box.y);
    ctx.scale(box.stretch,1);
    const width=box.width/box.stretch;
    const glyphs=characters(text);
    ctx.textAlign='center';
    if(spread&&glyphs.length>1&&ctx.measureText(text).width<=width){
      const pad=box.size/2;
      glyphs.forEach((glyph,i)=>ctx.fillText(glyph,pad+(width-2*pad)*i/(glyphs.length-1),0));
    }else{
      ctx.fillText(text,width/2,0,width);
    }
    ctx.restore();
  }
  function createErasurePattern(ctx){
    const tile=root.document.createElement('canvas');
    const spacing=9, cellsPerSide=20;
    tile.width=tile.height=spacing*cellsPerSide;
    const texture=tile.getContext('2d');
    // Repeat the same texture on redraw so preview and print retain the same fragments.
    let seed=2957;
    function random(){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return seed/4294967296;
    }
    const fragments=[
      [-1,-.13],[-.65,-.72],[.24,-1],[1,-.34],[.71,.62],[-.29,1],[-.85,.38]
    ];
    // The unpainted gaps in the tile remove ink completely.
    for(let row=0;row<cellsPerSide;row++){
      for(let col=0;col<cellsPerSide;col++){
        if(random()<.24)continue;
        texture.save();
        texture.translate((col+.3+random()*.4)*spacing,(row+.3+random()*.4)*spacing);
        texture.rotate((random()-.5)*1.6);
        const halfWidth=1.65+random()*2.45,halfHeight=1+random()*1.7;
        texture.fillStyle=`rgba(0,0,0,${.36+random()*.38})`;
        texture.beginPath();
        for(const [x,y] of fragments){
          const edge=.75+random()*.5;
          texture.lineTo(x*halfWidth*edge,y*halfHeight*edge);
        }
        texture.closePath();
        texture.fill();
        texture.restore();
      }
    }
    return ctx.createPattern(tile,'repeat');
  }
  function draw(canvas,memory,assets,characters=Array.from){
    canvas.width=WIDTH;canvas.height=HEIGHT;
    const ctx=canvas.getContext('2d'),{original,clean}=assets;
    if(!original?.naturalWidth||!clean?.naturalWidth)throw new Error('Postcard artwork is not ready.');
    // Native Illustrator artwork with only the variable text operators removed.
    ctx.drawImage(clean,0,0,WIDTH,HEIGHT);
    ctx.fillStyle='#090909';ctx.textAlign='left';ctx.textBaseline='alphabetic';
    drawGold(ctx,memory.username,boxes.sender,characters,true);
    drawGold(ctx,memory.recipientUsername,boxes.recipient,characters,true);
    const departure=dateLabel(memory.registeredAt,'発'),arrival=dateLabel(memory.receivedAt,'着');
    const spaceDate=value=>value.replace(/(\d)([年月日])/g,'$1 $2');
    drawGold(ctx,spaceDate(departure),boxes.departure,characters);
    drawGold(ctx,spaceDate(arrival),boxes.arrival,characters);
    const body=layoutBody(ctx,memory,characters);
    ctx.font=`${body.size}px ${hand}`;
    body.glyphs.filter(char=>!char.erased).forEach(char=>ctx.fillText(char.text,char.x,char.y));
    if(body.erased){
      const {ink,erasurePattern}=assets;
      const faded=ink.getContext('2d');faded.globalCompositeOperation='source-over';faded.clearRect(0,0,WIDTH,HEIGHT);
      faded.font=ctx.font;faded.fillStyle='#090909';faded.textAlign='left';faded.textBaseline='alphabetic';
      body.glyphs.filter(char=>char.erased).forEach(char=>faded.fillText(char.text,char.x,char.y));
      faded.globalCompositeOperation='destination-in';
      faded.fillStyle=erasurePattern;
      faded.fillRect(0,0,WIDTH,HEIGHT);
      faded.globalCompositeOperation='source-over';ctx.drawImage(ink,0,0);
    }
    const request=drawRequest(ctx,memory.request,characters);
    ctx.drawImage(original,qr.x,qr.y,qr.width,qr.height,qr.x,qr.y,qr.width,qr.height);
    canvas.setAttribute('aria-label',describe(memory));
    canvas.dataset.render=JSON.stringify({template:'Postcard0.ai',width:WIDTH,height:HEIGHT,sender:memory.username,recipient:memory.recipientUsername||'',departure,arrival,body:{size:body.size,lines:body.lines.length,erased:body.erased},erasure:'fragmented-ink',request:{size:request.size,lines:request.lines.length},qr:'original'});
    return {body,request};
  }
  function cropTarget(canvas){
    if(canvas.width!==WIDTH||canvas.height!==HEIGHT)throw new Error('ポストカードの画像サイズが一致しません。');
    const result=root.document.createElement('canvas');
    result.width=target.width;result.height=target.height;
    const ctx=result.getContext('2d');
    ctx.drawImage(canvas,target.x,target.y,target.width,target.height,0,0,target.width,target.height);
    return result;
  }
  function drawOverlay(body,color='#c92323'){
    if(!body?.glyphs||!body.erased)throw new Error('復元する文字がありません。');
    const canvas=root.document.createElement('canvas');
    canvas.width=target.width;canvas.height=target.height;
    const ctx=canvas.getContext('2d');
    ctx.font=`${body.size}px ${hand}`;
    ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.fillStyle=color;
    for(const char of body.glyphs)if(char.erased)ctx.fillText(char.text,char.x-target.x,char.y-target.y);
    return canvas;
  }
  async function loadImage(src){
    // A file:// image would taint a canvas. Use a File from the chosen
    // directory, converted to a same-origin Blob URL, for exportable pixels.
    const file=await root.MemoRailLocalFiles.getFile(src);
    const url=URL.createObjectURL(file);
    try{return await new Promise((resolve,reject)=>{
      const image=new Image();
      const timer=setTimeout(()=>{image.onload=image.onerror=null;reject(new Error(`画像の読み込みがタイムアウトしました：${src}`));},20000);
      image.onload=()=>{clearTimeout(timer);resolve(image);};
      image.onerror=()=>{clearTimeout(timer);reject(new Error(`画像ファイルが見つからないか読み込めません：${src}`));};
      image.src=url;
    });}finally{URL.revokeObjectURL(url);}
  }
  async function fontAvailable(family,sample){
    try{
      const faces=await root.document.fonts.load(`34px "${family}"`,sample);
      return faces.length>0;
    }catch{
      return false;
    }
  }
  let ready;
  function load(){
    if(!ready)ready=Promise.all([
      loadImage('postcard/ticket-original.png'),
      loadImage('postcard/ticket-illustrator.png'),
      fontAvailable('MemoRail Kinkakuji','名前2026年'),
      fontAvailable('MemoRail Hand','思い出'),
      fontAvailable('MemoRail Charifont','思い出')
    ]).then(([original,clean,kinkakujiAvailable,,charifontAvailable])=>{
      const ink=root.document.createElement('canvas');ink.width=WIDTH;ink.height=HEIGHT;
      const erasurePattern=createErasurePattern(ink.getContext('2d'));
      return {original,clean,ink,erasurePattern,kinkakujiAvailable,charifontAvailable};
    }).catch(error=>{
      ready=undefined;
      throw error;
    });
    return ready;
  }
  const api=Object.freeze({draw,load,layoutBody,dateLabel,describe,boxes,qr,target,cropTarget,drawOverlay,width:WIDTH,height:HEIGHT});
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.MemoRailPostcard=api;
})(typeof window!=='undefined'?window:globalThis);
