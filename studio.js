'use strict';
const $ = id => document.getElementById(id);
const canvas = $('painting'), ctx = canvas.getContext('2d');
let W = canvas.width, H = canvas.height;
const buffer = document.createElement('canvas');
buffer.width = W; buffer.height = H;
// Keep the stored paint on one raster backend when replaying an undo/redo.
const committed = buffer.getContext('2d', {willReadFrequently:true});
const works = window.VGWorks;
const images = new Map();
const blank = {id:'blank', title:'空白画布', year:'', museum:'暖白亚麻画布'};
const modes = [['oil','厚涂'],['dash','短触'],['swirl','旋纹']];
const turns = [], future = [];
let color, mode = 'oil', width = 24, base = blank;
let loading = false, picking = false, requested = 0;
let active = null, replying = false, frame = 0, toastTimer;

const prompts = {
  starry:'用手指绕着星星画个圈，松手看梵高接一笔。',
  sunflowers:'给一朵向日葵添片花瓣，松手看梵高接一笔。',
  irises:'沿蓝色花瓣画条弯线，松手看梵高接一笔。',
  bedroom:'给床上的被子添一道花纹，松手看梵高接一笔。',
  olive:'沿橄榄树枝画条弯线，松手看梵高接一笔。',
  field:'顺着麦浪画一道弧线，松手看梵高接一笔。',
  blank:'用手指画一条喜欢的线，松手看梵高接一笔。'
};
let hasDrawn = false;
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
function rebuild() {
  committed.fillStyle = '#f3efdf';
  committed.fillRect(0, 0, W, H);
  if (base.image) {
    committed.drawImage(images.get(base.id), 0, 0, W, H);
  } else {
    committed.fillStyle = '#91805f0c';
    for(let i=0;i<W;i+=4) committed.fillRect(i,0,1,H);
    for(let i=0;i<H;i+=3) committed.fillRect(0,i,W,1);
  }
  for(const [user, partner] of turns) { brush(committed,user); brush(committed,partner); }
  preview();
}
function controls() {
  const busy = Boolean(active || replying || loading);
  document.body.classList.toggle('drawing',Boolean(active || replying));
  $('firstStroke').hidden = hasDrawn;
  $('undo').disabled = busy || !turns.length;
  $('redo').disabled = busy || !future.length;
  $('save').disabled = busy;
  $('focusSave').disabled = busy;
  $('pick').disabled = busy;
  $('pick').setAttribute('aria-pressed',picking);
  for (const el of $('gallery').children) el.disabled = Boolean(active || replying);
  $('round').textContent = '已共绘 ' + turns.length + ' 轮';
  $('status').textContent = loading ? '正在铺开画布' : picking ? '轻点画布取色' : replying ? '梵高正在回应' : active ? '你正在绘画' : '轮到你落笔';
  $('status').parentNode.classList.toggle('busy',replying);
}
function position(e) {
  const r = canvas.getBoundingClientRect();
  return {x: Math.max(0,Math.min(W,(e.clientX-r.left)*W/r.width)), y:Math.max(0,Math.min(H,(e.clientY-r.top)*H/r.height)), p:e.pressure || 0.5};
}
function append(e) {
  const next = position(e), last = active.points[active.points.length-1];
  if(Math.hypot(last.x-next.x,last.y-next.y)>1.5) active.points.push(next);
}
canvas.onpointerdown = e => {
  if(loading || active || replying || !e.isPrimary || e.button !== 0) return;
  e.preventDefault();
  if(picking) {
    const pt = position(e);
    const pixel = committed.getImageData(Math.min(W-1,Math.floor(pt.x)),Math.min(H-1,Math.floor(pt.y)),1,1).data;
    const tone = '#' + Array.from(pixel.slice(0,3),value=>value.toString(16).padStart(2,'0')).join('');
    chooseColor(tone,'画布取色'); picking=false; controls(); return;
  }
  active = {canvasW:W,canvasH:H,id:e.pointerId, points:[position(e)], color, width, mode, seed:Math.floor(Math.random()*4294967296)};
  canvas.setPointerCapture(e.pointerId);
  preview(); controls();
};
canvas.onpointermove = e => {
  if(!active || active.id !== e.pointerId) return;
  const events = e.getCoalescedEvents?.();
  for(const item of events?.length ? events : [e]) append(item);
  if(!frame) frame = requestAnimationFrame(() => {frame=0; preview();});
};
function abortStroke(e) {
  if(!active || e.pointerId !== active.id) return;
  cancelAnimationFrame(frame); frame=0; active=null; preview(); controls();
}
canvas.onpointercancel = abortStroke;
canvas.onlostpointercapture = abortStroke;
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
  if(!active || active.id !== e.pointerId) return;
  append(e); cancelAnimationFrame(frame); frame=0;
  const user = active; active = null; replying = true; future.length=0;
  const paint={palette:base.colors || works.find(work=>work.id===$('paletteSource').value).colors,sampleGround};
  const partner=VGBrush.reply(user.points,user.color,user.width,user.seed,user.mode,W,H,paint);
  brush(committed,user); preview(); controls();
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
      brush(committed,partner); turns.push(pendingTurn); pendingTurn=null; hasDrawn=true; replying=false; preview(); controls(); saveDraft();
    }
  }
  requestAnimationFrame(respond);
};
function chooseColor(tone,name) {
  color=tone;
  $('colorName').textContent=name;
  $('hex').textContent=tone.toUpperCase();
  document.documentElement.style.setProperty('--ink-color',tone);
  for(const el of $('colors').children) el.setAttribute('aria-pressed',el.dataset.color.toLowerCase()===tone.toLowerCase());
}
function showPalette(work) {
  $('paletteSource').value=work.id;
  $('colors').replaceChildren();
  for(const [name,tone] of work.colors) {
    const el=document.createElement('button'); el.className='swatch'; el.dataset.color=tone;
    el.title=name+' · '+tone; el.setAttribute('aria-label',name); el.style.setProperty('--tone',tone);
    el.append(document.createElement('i')); el.onclick=()=>{picking=false;chooseColor(tone,name);controls();}; $('colors').append(el);
  }
  chooseColor(work.colors[0][1],work.colors[0][0]);
}
for(const work of works) $('paletteSource').add(new Option('取自《'+work.title+'》',work.id));
$('paletteSource').onchange=()=>{picking=false;showPalette(works.find(work=>work.id===$('paletteSource').value));controls();};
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
  VGBrush.draw(sample.getContext('2d'),path,type==='oil'?'#dfba73':type==='dash'?'#a0b68c':'#8fb4c8',type==='dash'?12:17,78,type);
  el.append(sample,document.createTextNode(label)); el.onclick=()=>{
    mode=type; for(const button of $('brushes').children) button.setAttribute('aria-pressed',button===el);
  }; $('brushes').append(el);
}
$('width').oninput=()=>{width=Number($('width').value);$('sizeValue').value=width+' px';$('width').style.setProperty('--progress',((width-5)/35*100)+'%');};
$('undo').onclick=()=>{future.push(turns.pop());rebuild();controls();saveDraft();};
$('redo').onclick=()=>{turns.push(future.pop());rebuild();controls();saveDraft();};
// In focus mode a second finger changes the gesture from painting to navigation.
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
  if(e.pointerType!=='touch' || !(wideScreen.matches || document.body.classList.contains('focus')) || replying) return;
  touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(touches.size!==2)return;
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
  const label = wideScreen.matches ? '收起工具' : on ? '退出专注画布' : '专注画布';
  $('focus').setAttribute('aria-pressed',String(on));
  $('focus').setAttribute('aria-label',label);
  $('focus').title=label;
  $('focusText').textContent=wideScreen.matches ? '收起工具' : on ? '退出' : '专注';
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
  if(active) abortStroke({pointerId:active.id});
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
  if(wideScreen.matches || document.body.classList.contains('focus'))applyView();
});
$('focus').onclick=toggleFocus;
$('showTools').onclick=toggleFocus;
if(wideScreen.matches) arrangeStudio();
const toolPanel=document.querySelector('.tools');
$('focusBrush').onclick=()=>{
  $('focusPanel').append(toolPanel);
  $('brushDialog').showModal();
};
$('focusSave').onclick=()=>$('save').click();
$('backToCanvas').onclick=()=>$('brushDialog').close();
$('brushDialog').addEventListener('close',()=>document.querySelector('.workspace').append(toolPanel));
document.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]') || e.defaultPrevented || e.isComposing) return;
  if(e.key==='Escape' && document.body.classList.contains('focus')) toggleFocus();
  if((e.metaKey||e.ctrlKey) && !e.altKey && e.key.toLowerCase()==='z' &&
     !e.target.closest('input,select,textarea,[contenteditable=true]')) {
    e.preventDefault();
    const action=e.shiftKey ? $('redo') : $('undo');
    if(!action.disabled) action.click();
  }
});
$('guide').onclick=()=>$('dialog').showModal();
$('close').onclick=()=>$('dialog').close();
$('dialog').onclick=e=>{
  if(e.target!==$('dialog')) return;
  const r=$('dialog').getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) $('dialog').close();
};
function notice(message) {
  clearTimeout(toastTimer); $('notice').textContent=message; toastTimer=setTimeout(()=>$('notice').textContent='',2400);
}
$('save').onclick=()=>buffer.toBlob(blob=>{
  if(!blob){notice('导出未完成，请再试一次');return;}
  const url=URL.createObjectURL(blob), link=document.createElement('a');
  link.href=url;link.download='和梵高一起画画-'+turns.length+'轮.png';
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);notice('作品已导出为 PNG');
},'image/png');
const audio=$('soundtrack');
$('scoreInfo').onclick=()=>$('recordingDialog').showModal();
let selectedTrack=null, listening=false, playAttempt=0;
function musicControls() {
  $('musicToggle').textContent=listening ? '暂停配乐' : '播放配乐';
  $('musicToggle').setAttribute('aria-pressed',String(listening));
}
async function startMusic() {
  const attempt=++playAttempt;
  listening=true; musicControls();
  try { await audio.play(); }
  catch(error) {
    if(attempt!==playAttempt) return;
    listening=false; musicControls(); notice('配乐未能播放，请点播放重试');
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
  $('scoreName').textContent=track.title;
  $('scoreDescription').textContent=track.description;
  $('recordingName').textContent=track.fullTitle;
  $('recordingArtist').textContent=track.artist;
  $('recordingRights').textContent=track.rights;
  $('recordingPage').href=track.source;
  $('recordingFile').href=track.original;
  if(listening) startMusic(); else musicControls();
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
  ++playAttempt; listening=false; musicControls(); notice('配乐无法读取，请点播放重试');
});
async function selectBase(work) {
  const request=++requested;
  loading=true; picking=false; controls();
  try {
    const img=images.get(work.id);
    if(img) await img.decode();
    if(request!==requested) return;
    base=work;
    $('firstStroke').textContent=prompts[work.id];
    selectSoundtrack(work.id);
    const ratio=img ? img.naturalWidth/img.naturalHeight : 1.4;
    W=Math.round(1400*Math.min(1,ratio));
    H=Math.round(W/ratio);
    canvas.width=buffer.width=W; canvas.height=buffer.height=H;
    document.documentElement.style.setProperty('--ratio',W/H);
    if(wideScreen.matches){fitWideTools();resetView();}
    document.querySelector('.ambience').style.setProperty('--art-image',img?'url('+work.image+')':'none');
    $('baseTitle').textContent=work.title;
    $('baseMeta').textContent=img ? work.year+' · '+work.museum : work.museum;
    $('museumLink').hidden=!img;
    if(img) $('museumLink').href=work.url;
    if(img || !color) showPalette(img ? work : works[0]);
    for(const el of $('gallery').children) el.setAttribute('aria-pressed',el.dataset.id===work.id);
    rebuild();
  } catch(error) {
    notice('画作未能打开，请重新选择');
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
  el.onclick=()=>selectBase(work); $('gallery').append(el);
}
$('workCount').textContent=works.length+' 幅馆藏作品';
const draftKey='vg-tab-draft-v1';
let pendingTurn=null, readyToSave=false, storageWarning=false;
function saveDraft() {
  if(!readyToSave) return;
  const savedTurns=pendingTurn ? turns.concat([pendingTurn]) : turns;
  try {
    sessionStorage.setItem(draftKey,JSON.stringify({entry:location.hash,base:base.id,turns:savedTurns,future,
      hasDrawn:hasDrawn || Boolean(pendingTurn),width,mode,color,name:$('colorName').textContent,palette:$('paletteSource').value}));
  } catch(error) {
    if(!storageWarning){notice('当前无法暂存草稿，请保存 PNG');storageWarning=true;}
  }
}
window.addEventListener('pagehide',saveDraft);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveDraft();});
async function openStudio() {
  const bases=[...works,blank];
  let draft;
  try {draft=JSON.parse(sessionStorage.getItem(draftKey));} catch(error) {draft=null;}
  if(draft?.entry!==location.hash || !Array.isArray(draft?.turns) || !Array.isArray(draft?.future)) draft=null;
  const initial=bases.find(work=>work.id===(draft?.base || location.hash.slice(1))) || works.find(work=>work.id==='starry') || works[0];
  if(draft){
    turns.push(...draft.turns); future.push(...draft.future); hasDrawn=Boolean(draft.hasDrawn);
  }
  await selectBase(initial);
  if(draft) {
    const source=works.find(work=>work.id===draft.palette);
    if(source)showPalette(source);
    if(draft.color)chooseColor(draft.color,draft.name);
    $('width').value=draft.width; $('width').oninput();
    const index=modes.findIndex(([key])=>key===draft.mode);
    if(index>=0)$('brushes').children[index].click();
    if(turns.length || future.length) notice('已恢复本标签页的画稿');
  }
  readyToSave=true;
}
openStudio();
