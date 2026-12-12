'use strict';
const $ = id => document.getElementById(id);
const languageKey='vg-language';
let chinese=false;
try {chinese=localStorage.getItem(languageKey)==='zh';} catch {}
const t=(zh,en)=>chinese ? zh : en;
const artInfo=work=>t(work,VGEnglishArt[work.id]);
const roundCount=n=>t(n+' 轮',n+' round'+(n===1?'':'s'));
const canvas = $('painting'), ctx = canvas.getContext('2d');
let W = canvas.width, H = canvas.height;
const buffer = document.createElement('canvas');
buffer.width = W; buffer.height = H;
// Keep the stored paint on one raster backend when replaying an undo/redo.
const committed = buffer.getContext('2d', {willReadFrequently:true});
const works = window.VGWorks;
const images = new Map();
const blank = {id:'blank', title:'空白画布', year:'', museum:'暖白亚麻画布'};
const modes = [['oil','厚涂','Oil'],['dash','短触','Dabs'],['swirl','旋纹','Swirl']];
const turns = [], future = [];
let color, mode = 'oil', width = 24, base = blank;
let loading = false, picking = false, requested = 0;
let active = null, replying = false, frame = 0, toastTimer;

const prompts = {
  starry:'绕星星画个圈，松手看梵高接一笔。',
  sunflowers:'添一片花瓣，松手看梵高接一笔。',
  irises:'沿花瓣画条弧，松手看梵高接一笔。',
  bedroom:'给被子添条纹，松手看梵高接一笔。',
  olive:'顺着树枝画，松手看梵高接一笔。',
  field:'顺着麦浪画，松手看梵高接一笔。',
  blank:'随手画条线，松手看梵高接一笔。'
};
let review=null, pickPointer=null;
function brush(target, stroke, points = stroke.points) {
  // Centre an existing mark when the selected painting has a different aspect ratio.
  const scale = Math.min(W/stroke.canvasW, H/stroke.canvasH);
  target.save();
  target.translate((W-stroke.canvasW*scale)/2, (H-stroke.canvasH*scale)/2);
  target.scale(scale,scale);
  VGBrush.draw(target, points, stroke.color, stroke.width, stroke.seed, stroke.mode, stroke.texture);
  target.restore();
}
function preview() {
  ctx.drawImage(buffer, 0, 0);
  if (active) brush(ctx, active);
}
function paintBase(target) {
  target.fillStyle = '#f3efdf';
  target.fillRect(0, 0, W, H);
  if (base.image) {
    target.drawImage(images.get(base.id), 0, 0, W, H);
  } else {
    target.fillStyle = '#91805f0c';
    for(let i=0;i<W;i+=4) target.fillRect(i,0,1,H);
    for(let i=0;i<H;i+=3) target.fillRect(0,i,W,1);
  }
}
function rebuild() {
  paintBase(committed);
  for(const [user, partner] of turns) { brush(committed,user); brush(committed,partner); }
  preview();
}
function controls() {
  const busy = Boolean(active || replying || loading || review);
  $('firstStroke').hidden = turns.length > 0;
  $('review').hidden = !turns.length;
  $('cancelPick').hidden = !picking;
  $('endPreview').hidden = review!=='original';
  const replaying=review && review!=='original';
  $('replay').disabled=busy && !replaying;
  $('replayLabel').textContent=!replaying ? t('回放','Replay') : review.paused ? t('继续回放','Resume') : t('暂停','Pause');
  $('replay').querySelector('use').setAttribute('href',replaying && !review.paused ? '#i-pause' : '#i-play');
  stage.classList.toggle('reviewing',Boolean(review));
  for(const id of ['sketchbook','openGallery','newWork','compare']) $(id).disabled=busy;
  $('undo').disabled = busy || !turns.length;
  $('redo').disabled = busy || !future.length;
  $('save').disabled = busy;
  $('focusSave').disabled = busy;
  $('pick').disabled = busy;
  $('pick').setAttribute('aria-pressed',picking);
  $('round').textContent = t('已共绘 '+turns.length+' 轮',roundCount(turns.length));
  $('status').textContent = loading ? t('正在铺开画布','Loading…') :
    review==='original' ? t('欣赏原画','Original') : review ? replayStatus() :
    picking ? t('轻点画布取色','Pick a color') : replying ? t('梵高正在回应','Van Gogh’s turn') :
    active ? t('你正在绘画','Painting…') : t('轮到你落笔','Your turn');
  $('status').parentNode.classList.toggle('busy',replying);
}
function position(e) {
  const r = canvas.getBoundingClientRect();
  const coord=(v,max)=>Math.round(Math.max(0,Math.min(max,v))*100)/100;
  return {x:coord((e.clientX-r.left)*W/r.width,W), y:coord((e.clientY-r.top)*H/r.height,H), p:e.pressure || 0.5};
}
function append(e) {
  const next = position(e), last = active.points[active.points.length-1];
  if(Math.hypot(last.x-next.x,last.y-next.y)>1.5) active.points.push(next);
}
canvas.onpointerdown = e => {
  if(loading || active || replying || !e.isPrimary || e.button !== 0) return;
  e.preventDefault();
  if(review) {stopReview();return;}
  canvas.setPointerCapture(e.pointerId);
  if(picking) {pickPointer=e.pointerId;return;}
  active = {canvasW:W,canvasH:H,id:e.pointerId,pointerType:e.pointerType, points:[position(e)], color, width, mode, texture:{version:2},seed:Math.floor(Math.random()*4294967296)};
  preview(); controls();
};
canvas.onpointermove = e => {
  if(!active || active.id !== e.pointerId) return;
  if(active.pointerType==='mouse' && !(e.buttons&1)){finishStroke();return;}
  const events = e.getCoalescedEvents?.();
  for(const item of events?.length ? events : [e]) append(item);
  if(!frame) frame = requestAnimationFrame(() => {frame=0; preview();});
};
function abortStroke(e) {
  if(e.pointerId===pickPointer) pickPointer=null;
  if(!active || e.pointerId !== active.id) return;
  cancelAnimationFrame(frame); frame=0; active=null; preview(); controls();
}
// A trackpad can lose capture before pointerup. Keep the last sampled point:
// cancellation events may carry (0,0). Touch cancellation still means navigation.
function interruptStroke(e) {
  if(active?.id===e.pointerId && active.pointerType==='mouse')finishStroke();
  else abortStroke(e);
}
canvas.onpointercancel = interruptStroke;
canvas.onlostpointercapture = interruptStroke;
window.addEventListener('blur',()=>{
  if(active?.pointerType==='mouse')finishStroke();
});
// Read the existing paint under seven evenly spaced parts of the reply. A median
// patch resists isolated bright canvas flecks without reading the whole bitmap.
function sampleGround(points) {
  const samples=[];
  for(let i=0;i<7;i++){
    const pt=points[Math.round((points.length-1)*i/6)];
    const x=Math.max(0,Math.min(W-5,Math.round(pt.x)-2));
    const y=Math.max(0,Math.min(H-5,Math.round(pt.y)-2));
    const {data}=committed.getImageData(x,y,5,5);
    const rgb=[0,0,0];
    for(let k=0;k<data.length;k+=4){
      rgb[0]+=data[k];rgb[1]+=data[k+1];rgb[2]+=data[k+2];
    }
    samples.push(rgb.map(v=>Math.round(v/25)));
  }
  const brightness=rgb=>.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  samples.sort((a,b)=>brightness(a)-brightness(b));
  return samples[3];
}
canvas.onpointerup = e => {
  if(picking && pickPointer===e.pointerId) {
    pickPointer=null;
    const pt=position(e);
    const pixel=committed.getImageData(Math.min(W-1,Math.floor(pt.x)),Math.min(H-1,Math.floor(pt.y)),1,1).data;
    const tone='#'+Array.from(pixel.slice(0,3),value=>value.toString(16).padStart(2,'0')).join('');
    chooseColor(tone); picking=false; controls(); return;
  }
  if(!active || active.id !== e.pointerId) return;
  append(e); finishStroke();
};
function finishStroke() {
  cancelAnimationFrame(frame); frame=0;
  const user = active; active = null; replying = true; future.length=0;
  const paint={palette:base.colors || works.find(work=>work.id===$('paletteSource').value).colors,sampleGround};
  const partner=VGBrush.reply(user.points,user.color,user.width,user.seed,user.mode,W,H,paint);
  snapshot(); brush(committed,user); preview(); controls();
  partner.canvasW = W; partner.canvasH = H;
  const travel=partner.points.reduce((distance,pt,i,pts)=>i===0 ? 0 :
    distance+Math.hypot(pt.x-pts[i-1].x,pt.y-pts[i-1].y),0);
  const duration=Math.max(260,Math.min(800,210+travel*1.55));
  const start = performance.now();
  pendingTurn = [user,partner];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function respond(now) {
    const elapsed=reduced ? 1 : Math.max(0,Math.min(1,(now-start-100)/duration));
    const progress=elapsed*elapsed*(3-2*elapsed);
    if(progress < 1) {
      ctx.drawImage(buffer,0,0);
      if(progress>0) {
        const visible=partner.points.slice(0,Math.ceil(progress*partner.points.length));
        brush(ctx,partner,visible);
        // Mark the moving brush tip on the preview only.
        const tip=visible[visible.length-1];
        ctx.save();ctx.beginPath();ctx.arc(tip.x,tip.y,partner.width*.85,0,2*Math.PI);
        ctx.strokeStyle='#262318cc';ctx.lineWidth=5;ctx.stroke();
        ctx.strokeStyle='#ffefb9';ctx.lineWidth=2.5;ctx.stroke();ctx.restore();
      }
      requestAnimationFrame(respond);
    } else {
      brush(committed,partner); turns.push(pendingTurn); pendingTurn=null; replying=false; preview(); changed();
    }
  }
  requestAnimationFrame(respond);
}
// Previews never alter the editable painting or its history.
function stopReview() {
  if(review && review!=='original')cancelAnimationFrame(review.frame);
  review=null; preview(); controls();
}
function replayStatus() {
  if(review.paused)return t('已暂停','Paused');
  const round=1+Math.floor(review.cursor/2);
  return t('第 '+round+' 轮 · '+(review.cursor%2 ? '梵高' : '你'),
    round+' · '+(review.cursor%2 ? 'Van Gogh' : 'You'));
}
function startReview(replay) {
  picking=false;
  const layer=document.createElement('canvas');
  layer.width=W; layer.height=H;
  const paint=layer.getContext('2d',{willReadFrequently:true});
  paintBase(paint);
  if(!replay){review='original';ctx.drawImage(layer,0,0);controls();return;}
  const strokes=turns.flat();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const beat=Math.min(650,30000/strokes.length);
  let start=performance.now(), elapsed=0;
  function tick(now) {
    elapsed=Math.max(0,now-start);
    const time=elapsed/beat;
    while(review.cursor<strokes.length && review.cursor+1<=time) brush(paint,strokes[review.cursor++]);
    if(review.cursor===strokes.length){stopReview();return;}
    ctx.drawImage(layer,0,0);
    const stroke=strokes[review.cursor];
    const progress=reduced ? 1 : Math.min(1,(time-review.cursor)*1.25);
    if(progress) brush(ctx,stroke,stroke.points.slice(0,Math.ceil(progress*stroke.points.length)));
    const label=replayStatus();
    if($('status').textContent!==label) $('status').textContent=label;
    review.frame=requestAnimationFrame(tick);
  }
  review={cursor:0,paused:false,toggle(){
    review.paused=!review.paused;
    if(review.paused)cancelAnimationFrame(review.frame);
    else {
      start=performance.now()-elapsed;
      review.frame=requestAnimationFrame(tick);
    }
    controls();
  }};
  controls();tick(start);
}
$('endPreview').onclick=stopReview;
$('compare').onclick=()=>startReview(false);
$('replay').onclick=()=>review ? review.toggle() : startReview(true);
const samples=[];
function chooseColor(tone) {
  color=tone;
  for(const {sample,path,type} of samples) {
    const paint=sample.getContext('2d');
    paint.clearRect(0,0,sample.width,sample.height);
    VGBrush.draw(paint,path,tone,type==='dash'?13:19,78,type,{version:2});
  }
  const swatch=Array.from($('colors').children).find(el=>el.dataset.color===tone);
  $('colorName').textContent=swatch?.getAttribute('aria-label') || t('画布取色','Sampled color');
  $('hex').textContent=tone.toUpperCase();
  document.documentElement.style.setProperty('--ink-color',tone);
  for(const el of $('colors').children) el.setAttribute('aria-pressed',el.dataset.color.toLowerCase()===tone.toLowerCase());
}
function showPalette(work,selected=work.colors[0][1]) {
  $('paletteSource').value=work.id;
  $('colors').replaceChildren();
  for(const [name,tone] of work.colors) {
    const el=document.createElement('button'); el.className='swatch'; el.dataset.color=tone;
    const label=t(name,VGEnglishArt[work.id].colors[$('colors').childElementCount]);
    el.title=label+' · '+tone; el.setAttribute('aria-label',label);
    const dab=document.createElement('canvas');
    dab.width=120;dab.height=88;
    const seed=$('colors').childElementCount+7;
    VGBrush.draw(dab.getContext('2d'),[{x:36,y:51,p:.9},{x:82,y:37,p:.93}],tone,59,seed,'oil',{version:2});
    el.append(dab); el.onclick=()=>{picking=false;chooseColor(tone);controls();}; $('colors').append(el);
  }
  chooseColor(selected);
}
for(const work of works) $('paletteSource').add(new Option('',work.id));
$('paletteSource').onchange=()=>{picking=false;showPalette(works.find(work=>work.id===$('paletteSource').value));controls();};
$('cancelPick').onclick=()=>{picking=false;pickPointer=null;controls();};
$('pick').onclick=()=>{
  picking=!picking; controls();
  if(picking && $('brushDialog').open) $('brushDialog').close();
  if(picking) canvas.scrollIntoView({block:'nearest',behavior:'instant'});
};
for(const [type,label] of modes) {
  const el=document.createElement('button'); el.className='brush'; el.setAttribute('aria-pressed',type===mode);
  const sample=document.createElement('canvas'); sample.width=150; sample.height=54;
  const path=[];
  for(let i=0;i<=52;i++) {
    const t=i/52;
    path.push({x:15+120*t,y:29-10*Math.sin(t*Math.PI*1.7)+(type==='swirl'?8*Math.sin(t*8):0),p:Math.sin(Math.PI*t)*0.8+0.12});
  }
  samples.push({sample,path,type});
  el.append(sample,document.createTextNode(label)); el.onclick=()=>{
    mode=type; for(const button of $('brushes').children) button.setAttribute('aria-pressed',button===el);
  }; $('brushes').append(el);
}
$('width').oninput=()=>{width=Number($('width').value);$('sizeValue').value=width+' px';$('width').style.setProperty('--progress',((width-5)/35*100)+'%');};
// Keep a single previous frame for the common case of undoing the last pair.
const previous=document.createElement('canvas');
function snapshot() {
  if(previous.width!==W || previous.height!==H){previous.width=W;previous.height=H;}
  previous.getContext('2d',{willReadFrequently:true}).drawImage(buffer,0,0);
}
$('undo').onclick=()=>{
  future.push(turns.pop());
  if(previous.width) {
    committed.drawImage(previous,0,0);previous.width=0;preview();
  } else rebuild();
  changed();
};
$('redo').onclick=()=>{
  snapshot();
  const pair=future.pop();turns.push(pair);
  for(const stroke of pair) brush(committed,stroke);
  preview();changed();
};
// A second finger cancels painting or picking before the view starts moving.
const stage=document.querySelector('.stage'), surface=document.querySelector('.surface');
const touches=new Map();
let zoom=1, offsetX=0, offsetY=0, gesture=null;
let mousePan=null;
const historyButtons = document.querySelector('.art-actions');
function applyView() {
  const maxX=Math.max(0,(surface.offsetWidth*zoom-stage.clientWidth)/2);
  const maxY=Math.max(0,(surface.offsetHeight*zoom-stage.clientHeight)/2);
  offsetX=Math.max(-maxX,Math.min(maxX,offsetX));
  offsetY=Math.max(-maxY,Math.min(maxY,offsetY));
  surface.style.transform='translate('+offsetX+'px,'+offsetY+'px) scale('+zoom+')';
  $('resetView').hidden=zoom<=1;
  $('viewScale').textContent=Math.round(zoom*100)+'%';
}
function resetView() {
  endMousePan();
  touches.clear(); gesture=null; zoom=1; offsetX=0; offsetY=0; applyView();
}
$('resetView').onclick=resetView;
function endMousePan() {
  if(mousePan && stage.hasPointerCapture(mousePan.id)) stage.releasePointerCapture(mousePan.id);
  mousePan=null;
  stage.classList.remove('is-panning','pan-ready');
}
stage.addEventListener('wheel',e=>{
  if(!(wideScreen.matches || document.body.classList.contains('focus')) || active || gesture || mousePan ||
      e.ctrlKey || e.metaKey || !e.deltaY || e.target.closest('button')) return;
  e.preventDefault();
  const unit=e.deltaMode===1 ? 16 : e.deltaMode===2 ? stage.clientHeight : 1;
  const next=Math.max(1,Math.min(4,zoom*Math.exp(-e.deltaY*unit*.0025)));
  const box=stage.getBoundingClientRect();
  const x=e.clientX-box.left-box.width/2, y=e.clientY-box.top-box.height/2;
  offsetX=x-(x-offsetX)*next/zoom; offsetY=y-(y-offsetY)*next/zoom;
  zoom=next; applyView();
},{passive:false});
document.addEventListener('keydown',e=>{
  if(e.code!=='Space' || active || zoom<=1 || !stage.matches(':hover') || document.querySelector('dialog[open]') ||
     e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,select,textarea,[contenteditable=true]')) return;
  e.preventDefault();
  stage.classList.add('pan-ready');
});
document.addEventListener('keyup',e=>{if(e.code==='Space') endMousePan();});
window.addEventListener('blur',endMousePan);
function fingers() {
  const [a,b]=touches.values();
  const box=stage.getBoundingClientRect();
  return {x:(a.x+b.x)/2-box.left-box.width/2,y:(a.y+b.y)/2-box.top-box.height/2,
    distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
}
stage.addEventListener('pointerdown',e=>{
  if(e.target.closest('button'))return;
  if(e.pointerType==='mouse' && e.button===0 && stage.classList.contains('pan-ready')) {
    e.preventDefault(); e.stopPropagation();
    mousePan={id:e.pointerId,x:e.clientX-offsetX,y:e.clientY-offsetY};
    stage.classList.add('is-panning'); stage.setPointerCapture(e.pointerId);
    return;
  }
  if(e.pointerType!=='touch' || replying) return;
  touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(touches.size!==2)return;
  pickPointer=null;
  if(active)abortStroke({pointerId:active.id});
  for(const id of touches.keys())stage.setPointerCapture(id);
  gesture={...fingers(),zoom,offsetX,offsetY};
},true);
stage.addEventListener('pointermove',e=>{
  if(mousePan && e.pointerId===mousePan.id) {
    offsetX=e.clientX-mousePan.x; offsetY=e.clientY-mousePan.y; applyView(); return;
  }
  if(!touches.has(e.pointerId))return;
  touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(!gesture || touches.size!==2)return;
  const current=fingers();
  zoom=Math.max(1,Math.min(4,gesture.zoom*current.distance/gesture.distance));
  const scale=zoom/gesture.zoom;
  offsetX=current.x-(gesture.x-gesture.offsetX)*scale;
  offsetY=current.y-(gesture.y-gesture.offsetY)*scale;
  applyView();
},true);
for(const type of ['pointerup','pointercancel'])stage.addEventListener(type,e=>{
  if(mousePan && e.pointerId===mousePan.id) {
    mousePan=null; stage.classList.remove('is-panning');
  }
  touches.delete(e.pointerId);
  if(touches.size<2)gesture=null;
},true);
const wideScreen = matchMedia('(orientation: landscape), (hover: hover) and (pointer: fine) and (min-width: 761px)');
let manualWideFocus = null;
let portraitFocus = false;
function setFocus(on) {
  const compact=wideScreen.matches && on;
  if(compact!==($('focusBrush').parentNode===$('focusRail'))) {
    const turn=$('status').parentElement;
    if(compact) {
      $('focusRail').prepend(turn);
      $('showTools').before($('focusBrush'),historyButtons);
    } else {
      $('round').before(turn);
      $('focus').before($('focusBrush'));
      document.querySelector('.art-foot').append(historyButtons);
    }
  }
  document.body.classList.toggle('focus',on);
  const label = wideScreen.matches ? t('收起工具','Hide tools') : on ? t('退出专注画布','Exit focus mode') : t('专注画布','Focus mode');
  $('focus').setAttribute('aria-pressed',String(on));
  $('focus').setAttribute('aria-label',label);
  $('focus').title=label;
  $('focusText').textContent=wideScreen.matches ? t('收起工具','Focus') : on ? t('退出','Exit') : t('专注','Focus');
}
function fitWideTools() {
  if(!document.body.classList.contains('wide-studio')) return;
  const style=getComputedStyle(document.body);
  const usableWidth=document.body.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
  const room=usableWidth-$('wideStage').clientHeight*W/H;
  const minimum=parseFloat(style.getPropertyValue('--dock-min'));
  setFocus(manualWideFocus ?? (room < minimum));
}
function arrangeStudio() {
  const wide = wideScreen.matches;
  if(active) interruptStroke({pointerId:active.id});
  if(wide) portraitFocus=document.body.classList.contains('focus');
  document.body.classList.toggle('wide-studio',wide);
  $('wideStage').hidden=!wide;
  if(wide) {
    $('wideStage').prepend(stage);
    manualWideFocus=null;
    fitWideTools();
  } else {
    document.querySelector('.art-foot').before(stage);
    setFocus(portraitFocus);
  }
  resetView();
  window.scrollTo(0,0);
}
function toggleFocus() {
  const on=!document.body.classList.contains('focus');
  if(wideScreen.matches) manualWideFocus=on;
  const previousWidth=surface.offsetWidth;
  setFocus(on);
  if(wideScreen.matches && previousWidth && zoom>1) {
    const scale=surface.offsetWidth/previousWidth;
    offsetX*=scale; offsetY*=scale; applyView();
  } else resetView();
  if(wideScreen.matches) (on ? $('showTools') : $('focus')).focus({preventScroll:true});
  window.scrollTo(0,0);
}
wideScreen.addEventListener('change',arrangeStudio);
window.addEventListener('resize',()=>{
  fitWideTools();
  applyView();
});
$('focus').onclick=toggleFocus;
$('showTools').onclick=toggleFocus;
$('moveRail').onclick=()=>$('focusRail').classList.toggle('on-left');
if(wideScreen.matches) arrangeStudio();
const toolPanel=document.querySelector('.tools');
$('focusBrush').onclick=()=>{
  if(review)stopReview();
  $('focusPanel').append(toolPanel);
  $('brushDialog').showModal();
  $('brushDialog').scrollTop=0;
};
$('focusSave').onclick=()=>{$('save').click();$('brushDialog').close();};
$('backToCanvas').onclick=()=>$('brushDialog').close();
$('brushDialog').addEventListener('close',()=>$('musicStrip').before(toolPanel));
document.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]') || e.defaultPrevented || e.isComposing) return;
  if(e.key==='Escape') {
    if(review)stopReview();
    else if(picking)$('cancelPick').click();
    else if(document.body.classList.contains('focus'))toggleFocus();
  }
  if((e.metaKey||e.ctrlKey) && !e.altKey && e.key.toLowerCase()==='z' &&
     !e.target.closest('input,select,textarea,[contenteditable=true]')) {
    e.preventDefault();
    const action=e.shiftKey ? $('redo') : $('undo');
    if(!action.disabled) action.click();
  }
});
$('guide').onclick=()=>$('dialog').showModal();
$('close').onclick=()=>$('dialog').close();
for(const dialog of document.querySelectorAll('dialog')) dialog.onclick=e=>{
  if(e.target!==dialog) return;
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) dialog.close();
};
function notice(message) {
  clearTimeout(toastTimer); $('notice').textContent=message; toastTimer=setTimeout(()=>$('notice').textContent='',2400);
}
$('save').onclick=()=>buffer.toBlob(blob=>{
  if(!blob){notice(t('导出未完成，请再试一次','Export failed. Please try again.'));return;}
  const url=URL.createObjectURL(blob), link=document.createElement('a');
  link.href=url;link.download=t('和梵高一起画画-'+turns.length+'轮.png','Paint-with-Van-Gogh-'+turns.length+'.png');
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);notice(t('作品已导出为 PNG','PNG exported.'));
},'image/png');
const audio=$('soundtrack');
$('scoreInfo').onclick=()=>$('recordingDialog').showModal();
let selectedTrack=null, listening=false, playAttempt=0;
function musicControls() {
  $('musicToggle').setAttribute('aria-label',listening ? t('暂停配乐','Pause music') : t('播放配乐','Play music'));
  $('musicToggle').querySelector('use').setAttribute('href',listening ? '#i-pause' : '#i-play');
  $('musicToggle').setAttribute('aria-pressed',String(listening));
}
async function startMusic() {
  const attempt=++playAttempt;
  listening=true; musicControls();
  try { await audio.play(); }
  catch(error) {
    if(attempt!==playAttempt) return;
    listening=false; musicControls(); notice(t('配乐未能播放，请点播放重试','Could not play music. Tap play to try again.'));
  }
}
function selectSoundtrack(id) {
  const track=window.VGTracks?.[id] || null;
  if(track===selectedTrack) return;
  ++playAttempt;
  audio.pause(); selectedTrack=track;
  $('musicStrip').hidden=!track;
  if(!track) {
    listening=false; audio.removeAttribute('src'); audio.load(); musicControls(); return;
  }
  audio.src=track.src;
  showTrack();
  $('recordingPage').href=track.source;
  $('recordingFile').href=track.original;
  if(listening) startMusic(); else musicControls();
}
function showTrack() {
  if(!selectedTrack)return;
  const track=t(selectedTrack,VGEnglishArt[base.id].track);
  $('scoreName').textContent=track.title;
  $('scoreDescription').textContent=track.description;
  $('recordingNote').textContent=track.description;
  $('recordingName').textContent=track.fullTitle;
  $('recordingArtist').textContent=track.artist;
  $('recordingRights').textContent=track.rights;
}
$('musicToggle').onclick=()=>{
  if(!listening){startMusic();return;}
  ++playAttempt; listening=false; audio.pause(); musicControls();
};
audio.addEventListener('pause',()=>{
  if(listening && audio.paused){++playAttempt;listening=false;musicControls();}
});
audio.addEventListener('error',()=>{
  if(!listening || !audio.error) return;
  ++playAttempt; listening=false; musicControls(); notice(t('配乐无法读取，请点播放重试','Could not load music. Tap play to try again.'));
});
async function selectBase(work,draft) {
  const request=++requested;
  loading=true; picking=false; controls();
  try {
    const img=images.get(work.id);
    if(img) await img.decode();
    if(request!==requested) return;
    base=work; previous.width=0;
    if(draft){
      turns.splice(0,turns.length,...draft.turns);
      future.splice(0,future.length,...draft.future);
    }
    showTitle();
    selectSoundtrack(work.id);
    const ratio=img ? img.naturalWidth/img.naturalHeight : 1.4;
    W=Math.round(1400*Math.min(1,ratio));
    H=Math.round(W/ratio);
    canvas.width=buffer.width=W; canvas.height=buffer.height=H;
    document.documentElement.style.setProperty('--ratio',W/H);
    if(wideScreen.matches)fitWideTools();
    resetView();
    document.querySelector('.ambience').style.setProperty('--art-image',img?'url('+work.image+')':'none');
    $('museumLink').hidden=!img;
    if(img) $('museumLink').href=work.url;
    if(draft) {
      showPalette(works.find(item=>item.id===draft.palette) || works[0],draft.color);
      $('width').value=draft.width; $('width').oninput();
      const index=modes.findIndex(([key])=>key===draft.mode);
      if(index>=0)$('brushes').children[index].click();
    } else if(img || !color) showPalette(img ? work : works[0]);
    for(const el of $('gallery').children) el.setAttribute('aria-pressed',el.dataset.id===work.id);
    rebuild();
    return true;
  } catch(error) {
    notice(t('画作未能打开，请重新选择','Could not open that painting. Please choose another.'));
    console.error(error);
  } finally {
    if(request===requested){loading=false;controls();}
  }
}
for(const work of [...works,blank]) {
  const el=document.createElement('button');
  el.className='work'; el.dataset.id=work.id; el.setAttribute('aria-label',work.title);
  if(work.image) {
    const img=new Image(); img.alt=''; img.src=work.image;
    images.set(work.id,img); el.append(img);
  } else {
    const paper=document.createElement('span'); paper.className='paper-thumb'; el.append(paper);
  }
  const label=document.createElement('span'); label.textContent=work.title; el.append(label);
  el.onclick=async()=>{
    $('galleryDialog').close();
    if(base!==work && await selectBase(work)) changed();
  };
  $('gallery').append(el);
}
$('openGallery').onclick=()=>$('galleryDialog').showModal();

// Session drafts follow the tab. A sketchbook entry is an explicit, editable copy.
const draftKey='vg-tab-draft-v1';
let pendingTurn=null, readyToSave=false, storageWarning=false, archived=false;
function state() {
  return {entry:location.hash,base:base.id,turns:pendingTurn ? turns.concat([pendingTurn]) : turns,
    future,width,mode,color,name:$('colorName').textContent,palette:$('paletteSource').value};
}
function changed() {
  archived=false; controls(); saveDraft();
}
function inBook(action) {
  return new Promise((resolve,reject)=>{
    const db=indexedDB.open('app-studio-van-gogh',1);
    db.onupgradeneeded=()=>db.result.createObjectStore('works');
    db.onerror=reject;
    db.onsuccess=()=>{
      const tx=db.result.transaction('works','readwrite');
      const result=action(tx.objectStore('works'));
      tx.oncomplete=()=>resolve(result.result);
      tx.onabort=reject;
      db.result.close();
    };
  });
}
function warnStorage() {
  if(storageWarning)return;
  storageWarning=true;
  notice(t('无法暂存画稿，请存入画夹或导出 PNG','Unable to save this draft. Save a copy or export a PNG.'));
}
// Move bulky strokes to IndexedDB before the tab quota runs out. Keep the order,
// undo stack and recent strokes synchronous so even an immediate reload is safe.
let snapshotKey=null, writing=false;
const indices=new Map();
function indexHistory(key,history) {
  snapshotKey=key;
  indices.clear();
  history.forEach((pair,i)=>indices.set(pair,i));
}
function saveDraft() {
  if(!readyToSave || loading) return;
  const draft=state();
  const reference=pair=>indices.get(pair) ?? pair;
  const local={...draft,key:snapshotKey,turns:draft.turns.map(reference),future:draft.future.map(reference)};
  const json=JSON.stringify(local);
  let stored=false;
  try {
    sessionStorage.setItem(draftKey,json);
    stored=true;
  } catch { /* The tab can also share a smaller quota with other pages. */ }
  if(writing || (stored && json.length<2000000))return;
  if(!draft.turns.length && !draft.future.length){warnStorage();return;}
  const history=draft.turns.concat(draft.future);
  if(!stored && history.every(pair=>indices.has(pair))){warnStorage();return;}
  const key='tab-'+Date.now()+'-'+Math.random();
  writing=true;
  inBook(store=>store.put(history,key)).then(()=>{
    writing=false;
    const old=snapshotKey;
    indexHistory(key,history);
    saveDraft();
    if(old && sessionStorage.getItem(draftKey)?.includes(key))inBook(store=>store.delete(old)).catch(warnStorage);
  }).catch(()=>{writing=false;if(!stored)warnStorage();});
}
window.addEventListener('pagehide',saveDraft);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveDraft();});
const bases=[...works,blank];
async function openStudio() {
  let draft;
  try {
    draft=JSON.parse(sessionStorage.getItem(draftKey));
    if(draft?.key) {
      loading=true;controls();
      const history=await inBook(store=>store.get(draft.key));
      indexHistory(draft.key,history);
      const expand=record=>typeof record==='number' ? history[record] : record;
      draft.turns=draft.turns.map(expand);
      draft.future=draft.future.map(expand);
    }
  } catch {draft=null;}
  if(draft?.entry!==location.hash || !Array.isArray(draft?.turns) || !Array.isArray(draft?.future))draft=null;
  const initial=bases.find(work=>work.id===(draft?.base || location.hash.slice(1))) || works.find(work=>work.id==='starry') || works[0];
  await selectBase(initial,draft);
  if(draft && (turns.length || future.length))notice(t('已恢复本标签页的画稿','Draft restored.'));
  readyToSave=true;
}
function bookNotice(message) {
  $('bookStatus').textContent=message;
  if(!$('bookDialog').open)notice(message);
}
async function keepWork() {
  const thumb=document.createElement('canvas');
  thumb.width=Math.round(240*W/Math.max(W,H));thumb.height=Math.round(240*H/Math.max(W,H));
  thumb.getContext('2d').drawImage(buffer,0,0,thumb.width,thumb.height);
  const id=Date.now();
  const item={id,base:base.id,title:base.title,image:thumb.toDataURL('image/jpeg',.83),count:turns.length};
  const draft=state();
  await inBook(store=>{
    store.add(item,id);
    return store.add(draft,'painting-'+id);
  });
  archived=true;
  $('keep').disabled=true;
  bookNotice(t('已存入画夹，可以随时接着画。','Copy saved. Open it anytime to keep painting.'));
}
function needsSave() {
  return !archived && (turns.length>0 || future.length>0);
}
function confirmWork(title,note,action) {
  $('confirmTitle').textContent=title;
  $('confirmNote').textContent=note;
  $('proceed').textContent=action;
  const modal=$('confirmWork');
  modal.returnValue='';
  modal.showModal();
  return new Promise(resolve=>{
    modal.addEventListener('close',()=>resolve(modal.returnValue==='ok'),{once:true});
  });
}
$('dismiss').onclick=()=>$('confirmWork').close();
$('proceed').onclick=()=>$('confirmWork').close('ok');
async function bookAction(action) {
  const panel=$('bookDialog');
  const background=!panel.open;
  if(background){loading=true;controls();}
  else panel.inert=true;
  try {
    await action();
  } catch {
    bookNotice(t('未能读写本机画夹。请检查浏览器存储空间，也可以保存 PNG。','Sketchbook unavailable. Check browser storage or save a PNG.'));
  } finally {
    panel.inert=false;
    if(background){loading=false;controls();}
  }
}
async function changeWork(item) {
  const save=needsSave();
  if(save && !await confirmWork(item ? t('打开这幅画？','Open this painting?') : t('另起一幅？','Start fresh?'),
    t('当前画稿会先存入本机画夹，之后可以继续画。','Your current painting will be saved in your sketchbook first.'),item ? t('保存并打开','Save and open') : t('保存并新画','Save and start fresh')))return;
  await bookAction(async()=>{
    if(save)await keepWork();
    const draft=item ? await inBook(store=>store.get('painting-'+item.id)) : {...state(),turns:[],future:[]};
    if(!draft){bookNotice(t('没有找到这幅画稿，请重新打开画夹。','Painting not found. Reopen the sketchbook.'));return;}
    if(!await selectBase(bases.find(work=>work.id===draft.base),draft))return;
    archived=Boolean(item);
    const old=snapshotKey;
    indexHistory(null,[]);
    saveDraft();
    if(old && !writing && !storageWarning)inBook(store=>store.delete(old)).catch(warnStorage);
    $('bookDialog').close();
    if(save)notice(t('上一幅已存入画夹','Previous painting saved.'));
    window.scrollTo(0,0);
  });
}
async function listWorks() {
  const items=await inBook(store=>store.getAll(IDBKeyRange.bound(0,Number.MAX_SAFE_INTEGER)));
  $('savedWorks').replaceChildren();
  if(!items.length)bookNotice(needsSave() ? t('点「存入画夹」收藏当前画稿。','Tap “Save a copy” to keep this painting.') : t('画一笔，就能存入画夹。','Paint a stroke to save your first copy.'));
  for(const item of items.reverse()) {
    const row=document.createElement('div'), open=document.createElement('button'), remove=document.createElement('button');
    const image=new Image(), title=document.createElement('span'), details=document.createElement('small');
    row.className='saved-work'; image.alt='';image.src=item.image;
    const work=bases.find(work=>work.id===item.base || work.title===item.title);
    const name=work ? artInfo(work).title : item.title;
    title.textContent=name+' · '+roundCount(item.count);
    details.textContent=new Date(item.id).toLocaleString(document.documentElement.lang,{dateStyle:'medium',timeStyle:'short'});
    title.append(details);open.append(image,title);open.onclick=()=>changeWork(item);
    remove.className='text-tool';remove.textContent=t('删除','Delete');
    remove.onclick=async()=>{
      if(!await confirmWork(t('删除这份画稿？','Delete this copy?'),t('《'+name+'》的这份画稿删除后无法找回。','This copy of “'+name+'” will be permanently deleted.'),t('删除','Delete')))return;
      await bookAction(async()=>{
        await inBook(store=>{
          store.delete(item.id);
          return store.delete('painting-'+item.id);
        });
        archived=false;$('keep').disabled=!needsSave();
        bookNotice(t('已删除这份画稿。','Copy deleted.'));await listWorks();
      });
    };
    row.append(open,remove);$('savedWorks').append(row);
  }
}
$('sketchbook').onclick=()=>{
  $('bookStatus').textContent='';
  $('keep').disabled=!needsSave();
  $('bookDialog').showModal();
  bookAction(listWorks);
};
$('keep').onclick=()=>bookAction(async()=>{await keepWork();await listWorks();});
$('newWork').onclick=$('startFresh').onclick=()=>changeWork(null);
function showTitle() {
  const info=artInfo(base);
  $('firstStroke').textContent=t(prompts[base.id],info.prompt);
  $('baseTitle').textContent=info.title;
  $('baseMeta').textContent=(base.year ? base.year+' · ' : '')+info.museum;
}

// Cache the English UI once. Switch labels in place without reloading the drawing or audio.
const translations=[];
for(const attr of ['','aria-label','title']) {
  const key=attr ? 'data-zh-'+attr : 'data-zh';
  for(const node of document.querySelectorAll('['+key+']')) {
    const en=attr ? node.getAttribute(attr) : node.textContent;
    translations.push(()=>{
      const value=t(node.getAttribute(key),en);
      if(attr)node.setAttribute(attr,value);
      else node.textContent=value;
    });
  }
}
function localize() {
  document.documentElement.lang=t('zh-CN','en');
  for(const translate of translations)translate();
  $('language').textContent=t('EN','中文');
  $('language').lang=t('en','zh-CN');
  $('language').setAttribute('aria-label',t('Switch to English','切换到中文'));
  bases.forEach((work,i)=>{
    const button=$('gallery').children[i], title=artInfo(work).title;
    button.setAttribute('aria-label',title);
    button.lastElementChild.textContent=title;
    if(work.colors)$('paletteSource').options[i].text=t(title+' · 色板',work.id==='field' ? 'Wheat Field' : title);
  });
  modes.forEach(([,zh,en],i)=>$('brushes').children[i].lastChild.textContent=t(zh,en));
  if(color)showPalette(works.find(w=>w.id===$('paletteSource').value),color);
  showTitle();showTrack();musicControls();
  setFocus(document.body.classList.contains('focus'));
  controls();
}
$('language').onclick=()=>{
  chinese=!chinese;
  try {localStorage.setItem(languageKey,t('zh','en'));} catch {}
  $('notice').textContent='';
  localize();
};
localize();
openStudio();
