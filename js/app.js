'use strict';
/* Passport Photo Maker Pro — 100% client-side. Photos never leave the device. */
const $=id=>document.getElementById(id);
const MM_PER_IN=25.4;
const state={
 src:null,srcW:0,srcH:0,fileName:'',fileSize:0,objectUrl:null,
 rotation:0,zoom:1,offX:0,offY:0,
 adj:{brightness:0,contrast:0,saturation:0,exposure:0,sharpen:0},
 bgColor:null, /* null=original, 'transparent', or hex */
 mask:null,maskDirty:false,feather:1,
 brushMode:'move',brushSize:40,
 preset:null,dpi:300,custom:false,customW:35,customH:45,
 guides:true,compare:false,
 history:[],future:[]
};
let rotatedCache=null,rotatedFor=-1;

function toast(msg){const t=$('toast');t.textContent=msg;t.classList.add('show');clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove('show'),3400);}
function mmToPx(mm,dpi){return Math.round(mm/MM_PER_IN*dpi);}
function curSizeMm(){return state.custom?{w:state.customW,h:state.customH}:{w:state.preset.w,h:state.preset.h};}
function exportPx(){const s=curSizeMm();return{w:mmToPx(s.w,state.dpi),h:mmToPx(s.h,state.dpi)};}

/* ---------- theme ---------- */
(function(){const saved=localStorage.getItem('pp-theme');if(saved)document.documentElement.dataset.theme=saved;syncThemeBtn();})();
function syncThemeBtn(){$('themeToggle').textContent=document.documentElement.dataset.theme==='light'?'🌙 Dark':'☀ Light';}
$('themeToggle').addEventListener('click',()=>{const n=document.documentElement.dataset.theme==='light'?'dark':'light';document.documentElement.dataset.theme=n;localStorage.setItem('pp-theme',n);syncThemeBtn();});

/* ---------- presets ---------- */
function presetLabel(p){return p.country+' — '+p.doc;}
function renderPresetList(filter=''){
 const list=$('presetList');list.innerHTML='';
 const f=filter.trim().toLowerCase();
 const items=window.PRESETS.filter(p=>!f||(p.country+' '+p.doc).toLowerCase().includes(f));
 if(!items.length){list.innerHTML='<div style="padding:12px;color:var(--muted)">No matching country. Try another search or use a custom size.</div>';return;}
 items.forEach(p=>{
  const b=document.createElement('button');b.type='button';b.className='preset-item'+(state.preset&&state.preset.id===p.id&&!state.custom?' sel':'');
  b.setAttribute('role','option');b.dataset.presetId=p.id;
  b.innerHTML='<span>'+p.country+' · '+p.doc+' '+(p.verified?'<span class="tag ok">verified</span>':'<span class="tag approx">approx.</span>')+'</span><span class="dim">'+p.w+'×'+p.h+' mm</span>';
  b.addEventListener('click',()=>selectPreset(p.id));
  list.appendChild(b);
 });
}
function selectPreset(id){
 const p=window.PRESETS.find(x=>x.id===id);if(!p)return;
 state.preset=p;state.custom=false;$('customToggle').checked=false;$('customBox').classList.add('hidden');
 renderPresetList($('presetSearch').value);updateSpec();refresh();
}
function updateSpec(){
 const p=state.preset,px=exportPx(),s=curSizeMm();
 if(state.custom){
  $('presetSpec').innerHTML='<b>Custom size</b> — '+s.w+'×'+s.h+' mm · '+px.w+'×'+px.h+' px at '+state.dpi+' DPI.<br>Custom sizes are not an official specification.';
 }else{
  $('presetSpec').innerHTML='<b>'+presetLabel(p)+'</b> '+(p.verified?'<span class="tag ok">verified '+window.PRESET_VERIFIED_DATE+'</span>':'<span class="tag approx">approximate</span>')+
  '<br>Size: <b>'+p.w+'×'+p.h+' mm</b> · '+px.w+'×'+px.h+' px at '+state.dpi+' DPI'+
  '<br>Background: <b>'+p.bg+'</b><br>Head: '+p.head+'<br>Source: '+p.source;
 }
 $('exportInfo').textContent=state.src?
  'Output: '+s.w+'×'+s.h+' mm = '+px.w+'×'+px.h+' px at '+state.dpi+' DPI ('+(state.custom?'custom size':presetLabel(p))+').':
  'Output size: '+s.w+'×'+s.h+' mm = '+px.w+'×'+px.h+' px at '+state.dpi+' DPI. Upload a photo to download.';
}
$('presetSearch').addEventListener('input',e=>renderPresetList(e.target.value));
$('dpi').addEventListener('change',e=>{state.dpi=+e.target.value;updateSpec();updatePrint();});
$('customToggle').addEventListener('change',e=>{state.custom=e.target.checked;$('customBox').classList.toggle('hidden',!state.custom);renderPresetList($('presetSearch').value);updateSpec();refresh();});
['customW','customH'].forEach(id=>$(id).addEventListener('input',()=>{state.customW=Math.max(10,+$('customW').value||35);state.customH=Math.max(10,+$('customH').value||45);updateSpec();refresh();}));

/* guide table */
(function(){
 const ids=['pk-passport','us-passport','uk-passport','ca-passport','in-passport','au-passport','ae-visa','sa-visa','de-passport','cn-passport','jp-passport','schengen-visa'];
 const links={'pk-passport':'pakistan-passport-photo-size.html','us-passport':'usa-passport-photo-size.html','uk-passport':'uk-passport-photo-size.html','ca-passport':'canada-passport-photo-size.html','in-passport':'india-passport-photo-size.html','ae-visa':'uae-passport-photo-size.html'};
 $('guideTable').innerHTML=ids.map(id=>{const p=window.PRESETS.find(x=>x.id===id);
  return '<tr><td>'+p.country+'</td><td>'+p.doc+'</td><td>'+p.w+'×'+p.h+' mm</td><td>'+p.bg+'</td><td>'+(links[id]?'<a href="'+links[id]+'">Size guide</a>':'<a href="#countries">Use in tool</a>')+'</td></tr>';}).join('');
})();

/* ---------- image loading ---------- */
const MAX_BYTES=25*1024*1024,MAX_EDGE=2400;
async function loadFile(file){
 if(!file)return;
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)){toast('Please choose a JPG, PNG or WebP image.');return;}
 if(file.size>MAX_BYTES){toast('That file is larger than 25 MB. Please choose a smaller photo.');return;}
 try{
  let bmp=null;
  if(window.createImageBitmap){try{bmp=await createImageBitmap(file,{imageOrientation:'from-image'});}catch(e){bmp=null;}}
  if(!bmp){
   const url=URL.createObjectURL(file);
   bmp=await new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=rej;im.src=url;});
   bmp._url=url;
  }
  setSource(bmp,file.name,file.size);
  toast('Photo loaded. Pick your country size and adjust the crop.');
 }catch(e){toast('Could not read that image. Please try another file.');}
}
function setSource(img,name,size){
 const iw=img.width,ih=img.height,scale=Math.min(1,MAX_EDGE/Math.max(iw,ih));
 const c=document.createElement('canvas');c.width=Math.round(iw*scale);c.height=Math.round(ih*scale);
 c.getContext('2d').drawImage(img,0,0,c.width,c.height);
 if(state.objectUrl)URL.revokeObjectURL(state.objectUrl);
 state.objectUrl=img._url||null;
 state.src=c;state.srcW=c.width;state.srcH=c.height;state.fileName=name||'photo';state.fileSize=size||0;
 resetEdits(false);state.history=[];state.future=[];
 $('fileInfo').textContent=name+' · '+iw+'×'+ih+' px'+(size?' · '+(size/1024).toFixed(0)+' KB':'')+(scale<1?' · working copy '+c.width+'×'+c.height+' px':'');
 $('stageEmpty').classList.add('hidden');$('preview').classList.remove('hidden');
 refresh();updateSpec();updatePrint();
}
function resetEdits(push=true){
 state.rotation=0;state.zoom=1;state.offX=0;state.offY=0;
 state.adj={brightness:0,contrast:0,saturation:0,exposure:0,sharpen:0};
 state.bgColor=null;state.mask=null;state.maskDirty=false;state.compare=false;
 rotatedCache=null;rotatedFor=-1;
 syncControls();updateBgUI();
 if(push)pushHistory();
}
$('btnUpload').addEventListener('click',()=>$('fileInput').click());
$('fileInput').addEventListener('change',e=>{loadFile(e.target.files[0]);e.target.value='';});
$('cameraInput').addEventListener('change',e=>{loadFile(e.target.files[0]);e.target.value='';});
const dz=$('dropzone');
['dragenter','dragover'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.add('drag');}));
['dragleave','drop'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.remove('drag');}));
dz.addEventListener('drop',e=>loadFile(e.dataTransfer.files[0]));
document.addEventListener('paste',e=>{const f=[...(e.clipboardData||{}).files||[]][0];if(f)loadFile(f);});

/* camera */
let camStream=null;
$('btnCamera').addEventListener('click',async()=>{
 if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){$('cameraInput').click();return;}
 try{
  camStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false});
  $('camVideo').srcObject=camStream;$('cameraCard').classList.remove('hidden');$('camMsg').textContent='Centre your face, look at the camera, then tap Take Photo.';
 }catch(e){toast('Camera not available here — opening file picker instead.');$('cameraInput').click();}
});
function stopCamera(){if(camStream){camStream.getTracks().forEach(t=>t.stop());camStream=null;}$('cameraCard').classList.add('hidden');}
$('btnCamClose').addEventListener('click',stopCamera);
$('btnSnap').addEventListener('click',()=>{
 const v=$('camVideo');if(!v.videoWidth){toast('Camera is still starting…');return;}
 const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;
 c.getContext('2d').drawImage(v,0,0);stopCamera();setSource(c,'camera-photo.jpg',0);
 toast('Photo captured. Adjust the crop below.');
});

/* clear */
$('btnClear').addEventListener('click',()=>{
 stopCamera();
 if(state.objectUrl)URL.revokeObjectURL(state.objectUrl);
 state.src=null;state.objectUrl=null;state.fileName='';state.fileSize=0;state.history=[];state.future=[];
 resetEdits(false);
 $('fileInfo').textContent='';$('preview').classList.add('hidden');$('stageEmpty').classList.remove('hidden');
 $('qualityOut').innerHTML='<p class="kbd-hint">Photo cleared. Upload a new photo to run the check.</p>';
 updateSpec();updatePrint();toast('Photo cleared from this page.');
});

/* ---------- rendering pipeline ---------- */
function getRotated(){
 if(!state.src)return null;
 if(rotatedCache&&rotatedFor===state.rotation)return rotatedCache;
 const r=state.rotation,c=document.createElement('canvas');
 if(r===90||r===270){c.width=state.srcH;c.height=state.srcW;}else{c.width=state.srcW;c.height=state.srcH;}
 const x=c.getContext('2d');x.translate(c.width/2,c.height/2);x.rotate(r*Math.PI/180);
 x.drawImage(state.src,-state.srcW/2,-state.srcH/2);
 rotatedCache=c;rotatedFor=r;return c;
}
function transformFor(w,h){
 const rot=getRotated(),rw=rot.width,rh=rot.height;
 const scale=Math.max(w/rw,h/rh)*state.zoom;
 const dw=rw*scale,dh=rh*scale;
 return{rot,rw,rh,scale,dw,dh,dx:(w-dw)/2+state.offX*w,dy:(h-dh)/2+state.offY*h};
}
function filterString(){
 const a=state.adj;
 const b=(1+a.brightness/100)*(1+a.exposure/100);
 return 'brightness('+b.toFixed(3)+') contrast('+(1+a.contrast/100).toFixed(3)+') saturate('+(1+a.saturation/100).toFixed(3)+')';
}
function sharpenCanvas(c,amount){
 if(amount<=0)return;
 const x=c.getContext('2d'),w=c.width,h=c.height;
 const src=x.getImageData(0,0,w,h),out=x.createImageData(w,h);
 const s=src.data,o=out.data,k=amount/100*0.9;
 const kernel=[0,-k,0,-k,1+4*k,-k,0,-k,0];
 for(let y=0;y<h;y++)for(let xx=0;xx<w;xx++){
  const i=(y*w+xx)*4;
  for(let ch=0;ch<3;ch++){
   let v=0,ki=0;
   for(let ky=-1;ky<=1;ky++)for(let kx=-1;kx<=1;kx++){
    const px=Math.min(w-1,Math.max(0,xx+kx)),py=Math.min(h-1,Math.max(0,y+ky));
    v+=s[(py*w+px)*4+ch]*kernel[ki++];
   }
   o[i+ch]=Math.max(0,Math.min(255,v));
  }
  o[i+3]=s[i+3];
 }
 x.putImageData(out,0,0);
}
function renderPhoto(w,h,opts={}){
 const out=document.createElement('canvas');out.width=w;out.height=h;
 if(!state.src)return out;
 const t=transformFor(w,h),x=out.getContext('2d');
 const subj=document.createElement('canvas');subj.width=w;subj.height=h;
 const sx=subj.getContext('2d');
 if(!opts.original)sx.filter=filterString();
 sx.drawImage(t.rot,t.dx,t.dy,t.dw,t.dh);
 if(!opts.original&&state.adj.sharpen>0)sharpenCanvas(subj,state.adj.sharpen);
 const cutout=!opts.original&&state.maskDirty&&state.mask;
 if(cutout){
  const m=document.createElement('canvas');m.width=w;m.height=h;
  const mx=m.getContext('2d');
  if(state.feather>0)mx.filter='blur('+state.feather+'px)';
  mx.drawImage(state.mask,t.dx,t.dy,t.dw,t.dh);
  sx.globalCompositeOperation='destination-in';sx.drawImage(m,0,0);
 }
 if(!opts.original&&state.bgColor&&state.bgColor!=='transparent'){x.fillStyle=state.bgColor;x.fillRect(0,0,w,h);}
 else if(opts.flatten){x.fillStyle='#ffffff';x.fillRect(0,0,w,h);}
 x.drawImage(subj,0,0);
 return out;
}
function drawGuides(x,w,h){
 x.save();x.strokeStyle='rgba(79,140,255,.95)';x.lineWidth=Math.max(1.5,w/300);x.setLineDash([8,6]);
 x.beginPath();x.moveTo(w/2,0);x.lineTo(w/2,h);x.stroke();
 const headH=h*0.72,headW=w*0.62,top=h*0.07;
 x.beginPath();x.ellipse(w/2,top+headH/2,headW/2,headH/2,0,0,Math.PI*2);x.stroke();
 x.strokeStyle='rgba(34,195,166,.95)';
 x.beginPath();x.moveTo(w*0.08,h*0.42);x.lineTo(w*0.92,h*0.42);x.stroke(); /* eye line */
 x.beginPath();x.moveTo(w*0.08,top+headH);x.lineTo(w*0.92,top+headH);x.stroke(); /* chin line */
 x.setLineDash([]);x.fillStyle='rgba(20,32,58,.85)';
 x.font='600 '+Math.max(11,w/38)+'px system-ui';
 const label='head guide · eyes on green line';
 const tw=x.measureText(label).width+16;
 x.beginPath();x.roundRect((w-tw)/2,h-30,tw,22,6);x.fill();
 x.fillStyle='#fff';x.textAlign='center';x.fillText(label,w/2,h-15);
 x.restore();
}
function refresh(){
 if(!state.src)return;
 const s=curSizeMm(),aspect=s.w/s.h;
 let w=600,h=Math.round(600/aspect);
 if(h>820){h=820;w=Math.round(820*aspect);}
 const pv=$('preview');pv.width=w;pv.height=h;
 const x=pv.getContext('2d');
 if(state.compare){
  const before=renderPhoto(w,h,{original:true,flatten:true});
  const after=renderPhoto(w,h,{flatten:state.bgColor!=='transparent'});
  x.drawImage(before,0,0);
  x.save();x.beginPath();x.rect(w/2,0,w/2,h);x.clip();x.drawImage(after,0,0);x.restore();
  x.fillStyle='rgba(20,32,58,.85)';x.fillRect(8,8,64,24);x.fillRect(w-72,8,64,24);
  x.fillStyle='#fff';x.font='700 13px system-ui';x.textAlign='center';
  x.fillText('Before',40,24);x.fillText('After',w-40,24);
  x.strokeStyle='#fff';x.lineWidth=2;x.beginPath();x.moveTo(w/2,0);x.lineTo(w/2,h);x.stroke();
 }else{
  const img=renderPhoto(w,h,{});
  x.clearRect(0,0,w,h);x.drawImage(img,0,0);
  if(state.guides)drawGuides(x,w,h);
 }
 pv.style.cursor=state.brushMode==='move'?'grab':'crosshair';
}

/* ---------- history (undo/redo) ---------- */
function snapshot(){
 return JSON.stringify({rotation:state.rotation,zoom:state.zoom,offX:state.offX,offY:state.offY,
  adj:state.adj,bgColor:state.bgColor,feather:state.feather,maskDirty:state.maskDirty,
  mask:(state.maskDirty&&state.mask)?state.mask.toDataURL():null});
}
function pushHistory(){
 if(!state.src)return;
 state.history.push(snapshot());
 if(state.history.length>30)state.history.shift();
 state.future=[];syncUndoBtns();
}
function restore(json){
 const s=JSON.parse(json);
 state.rotation=s.rotation;state.zoom=s.zoom;state.offX=s.offX;state.offY=s.offY;
 state.adj=s.adj;state.bgColor=s.bgColor;state.feather=s.feather;state.maskDirty=s.maskDirty;
 rotatedCache=null;rotatedFor=-1;
 if(s.mask){const im=new Image();im.onload=()=>{const c=document.createElement('canvas');c.width=im.width;c.height=im.height;c.getContext('2d').drawImage(im,0,0);state.mask=c;refresh();};im.src=s.mask;}
 else state.mask=null;
 syncControls();updateBgUI();refresh();updatePrint();
}
function syncUndoBtns(){$('btnUndo').disabled=!state.history.length;$('btnRedo').disabled=!state.future.length;}
$('btnUndo').addEventListener('click',()=>{if(!state.history.length)return;state.future.push(snapshot());restore(state.history.pop());syncUndoBtns();});
$('btnRedo').addEventListener('click',()=>{if(!state.future.length)return;state.history.push(snapshot());restore(state.future.pop());syncUndoBtns();});

/* ---------- controls ---------- */
function syncControls(){
 $('zoom').value=Math.round(state.zoom*100);$('zoomVal').textContent=Math.round(state.zoom*100)+'%';
 ['brightness','contrast','saturation','exposure','sharpen'].forEach(k=>{$(k).value=state.adj[k];$(k+'Val').textContent=state.adj[k];});
 $('feather').value=state.feather;$('featherVal').textContent=state.feather;
 $('brushSize').value=state.brushSize;$('brushSizeVal').textContent=state.brushSize;
 syncUndoBtns();
}
$('zoom').addEventListener('input',e=>{state.zoom=e.target.value/100;$('zoomVal').textContent=e.target.value+'%';refresh();});
$('zoom').addEventListener('change',()=>{pushHistory();updatePrint();});
['brightness','contrast','saturation','exposure','sharpen'].forEach(k=>{
 $(k).addEventListener('input',e=>{state.adj[k]=+e.target.value;$(k+'Val').textContent=e.target.value;refresh();});
 $(k).addEventListener('change',()=>{pushHistory();updatePrint();});
});
function rotate(dir){
 if(!state.src){toast('Upload a photo first.');return;}
 pushHistory();
 state.rotation=(state.rotation+dir+360)%360;
 if(state.mask){ /* rotate mask with the photo */
  const m=state.mask,c=document.createElement('canvas');c.width=m.height;c.height=m.width;
  const x=c.getContext('2d');x.translate(c.width/2,c.height/2);x.rotate(dir*Math.PI/180);
  x.drawImage(m,-m.width/2,-m.height/2);state.mask=c;
 }
 rotatedCache=null;rotatedFor=-1;refresh();updatePrint();
}
$('btnRotL').addEventListener('click',()=>rotate(-90));
$('btnRotR').addEventListener('click',()=>rotate(90));
$('btnReset').addEventListener('click',()=>{if(!state.src)return;pushHistory();resetEdits(false);refresh();updatePrint();toast('Edits reset.');});
$('btnCompare').addEventListener('click',()=>{if(!state.src){toast('Upload a photo first.');return;}state.compare=!state.compare;$('btnCompare').classList.toggle('active',state.compare);refresh();});
$('btnGuides').addEventListener('click',()=>{state.guides=!state.guides;$('btnGuides').textContent='Guides: '+(state.guides?'On':'Off');refresh();});

/* drag reposition + brush painting */
(function(){
 const pv=$('preview');let drag=null,painting=false;
 function pos(e){const r=pv.getBoundingClientRect();return{x:(e.clientX-r.left)*pv.width/r.width,y:(e.clientY-r.top)*pv.height/r.height};}
 function ensureMask(){
  if(state.mask)return;
  const rot=getRotated();const c=document.createElement('canvas');c.width=rot.width;c.height=rot.height;
  const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);state.mask=c;
 }
 function paint(p){
  ensureMask();
  const t=transformFor(pv.width,pv.height);
  const mx=(p.x-t.dx)/t.scale,my=(p.y-t.dy)/t.scale;
  const r=(state.brushSize/2)/t.scale;
  const x=state.mask.getContext('2d');
  x.save();
  if(state.brushMode==='erase'){x.globalCompositeOperation='destination-out';x.fillStyle='rgba(0,0,0,1)';}
  else{x.globalCompositeOperation='source-over';x.fillStyle='#fff';}
  x.beginPath();x.arc(mx,my,r,0,Math.PI*2);x.fill();x.restore();
  state.maskDirty=true;
  if(!state.bgColor)setBg('#ffffff',false);
  refresh();
 }
 pv.addEventListener('pointerdown',e=>{
  if(!state.src)return;pv.setPointerCapture(e.pointerId);
  if(state.brushMode==='move'){drag={...pos(e),offX:state.offX,offY:state.offY};}
  else{pushHistory();painting=true;paint(pos(e));}
 });
 pv.addEventListener('pointermove',e=>{
  if(drag){const p=pos(e);state.offX=drag.offX+(p.x-drag.x)/pv.width;state.offY=drag.offY+(p.y-drag.y)/pv.height;refresh();}
  else if(painting)paint(pos(e));
 });
 const end=()=>{if(drag){pushHistory();updatePrint();}if(painting)updatePrint();drag=null;painting=false;};
 pv.addEventListener('pointerup',end);pv.addEventListener('pointercancel',end);
 pv.addEventListener('wheel',e=>{if(!state.src)return;e.preventDefault();
  state.zoom=Math.min(3,Math.max(.5,state.zoom*(e.deltaY<0?1.06:0.94)));syncControls();refresh();},{passive:false});
})();

/* ---------- background ---------- */
function setBg(color,push=true){
 if(push&&state.src)pushHistory();
 state.bgColor=color;updateBgUI();refresh();updatePrint();
}
function updateBgUI(){
 document.querySelectorAll('#bgSwatches .swatch').forEach(b=>b.classList.toggle('sel',b.dataset.bg===state.bgColor));
 $('bgName').textContent=!state.bgColor?'Original background':
  state.bgColor==='transparent'?'Transparent background':'Background: '+state.bgColor;
}
document.querySelectorAll('#bgSwatches .swatch').forEach(b=>b.addEventListener('click',()=>{
 if(!state.src){toast('Upload a photo first.');return;}
 if(!state.maskDirty)toast('Colour chosen — now tap “AI Remove Background” or erase with the brush to reveal it.');
 setBg(b.dataset.bg);
}));
$('bgCustom').addEventListener('input',e=>{if(state.src)setBg(e.target.value,false);});
$('bgCustom').addEventListener('change',()=>pushHistory());
$('btnBgReset').addEventListener('click',()=>{
 if(!state.src)return;pushHistory();
 state.mask=null;state.maskDirty=false;state.bgColor=null;updateBgUI();refresh();updatePrint();
 toast('Original background restored.');
});
function setBrush(mode){
 state.brushMode=mode;
 $('brushErase').classList.toggle('active',mode==='erase');
 $('brushRestore').classList.toggle('active',mode==='restore');
 $('brushOff').classList.toggle('active',mode==='move');
 refresh();
}
$('brushErase').addEventListener('click',()=>setBrush('erase'));
$('brushRestore').addEventListener('click',()=>setBrush('restore'));
$('brushOff').addEventListener('click',()=>setBrush('move'));
$('brushSize').addEventListener('input',e=>{state.brushSize=+e.target.value;$('brushSizeVal').textContent=e.target.value;});
$('feather').addEventListener('input',e=>{state.feather=+e.target.value;$('featherVal').textContent=e.target.value;refresh();});
$('feather').addEventListener('change',()=>{pushHistory();updatePrint();});

/* AI background removal — MediaPipe Selfie Segmentation, loaded only on request.
   The model runs locally; the photo is never uploaded. */
let aiSeg=null,aiLoading=null;
function aiProgress(pct,msg){$('aiProgressBox').classList.remove('hidden');$('aiProgress').value=pct;$('aiStatus').textContent=msg;}
function loadScript(src){return new Promise((res,rej)=>{const s=document.createElement('script');s.src=src;s.onload=res;s.onerror=()=>rej(new Error('script load failed'));document.head.appendChild(s);});}
async function ensureAI(){
 if(aiSeg)return aiSeg;
 if(aiLoading)return aiLoading;
 aiLoading=(async()=>{
  aiProgress(10,'Downloading AI model library (one-time, a few MB)…');
  await loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/selfie_segmentation.js');
  aiProgress(45,'Initialising segmentation model…');
  const seg=new window.SelfieSegmentation({locateFile:f=>'https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/'+f});
  seg.setOptions({modelSelection:0});
  await seg.initialize();
  aiProgress(70,'Model ready.');
  aiSeg=seg;return seg;
 })();
 try{return await aiLoading;}catch(e){aiLoading=null;throw e;}
}
$('btnAI').addEventListener('click',async()=>{
 if(!state.src){toast('Upload a photo first.');return;}
 $('btnAI').disabled=true;
 try{
  const seg=await ensureAI();
  aiProgress(80,'Analysing your photo on this device…');
  const rot=getRotated();
  const maskCanvas=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(new Error('AI timed out')),60000);
   seg.onResults(res=>{
    clearTimeout(timer);
    try{
     const m=document.createElement('canvas');m.width=rot.width;m.height=rot.height;
     const x=m.getContext('2d');x.drawImage(res.segmentationMask,0,0,m.width,m.height);
     const img=x.getImageData(0,0,m.width,m.height),d=img.data;
     for(let i=0;i<d.length;i+=4){const a=d[i];d[i]=255;d[i+1]=255;d[i+2]=255;d[i+3]=a>110?255:0;}
     x.putImageData(img,0,0);resolve(m);
    }catch(err){reject(err);}
   });
   seg.send({image:rot}).catch(reject);
  });
  pushHistory();
  state.mask=maskCanvas;state.maskDirty=true;
  if(!state.bgColor||state.bgColor==='transparent')state.bgColor=(state.preset&&state.preset.bgHex)||'#ffffff';
  aiProgress(100,'Background removed. Pick a colour or tidy edges with the brush.');
  updateBgUI();refresh();updatePrint();
  toast('AI background removal done — check the edges and tidy with the brush if needed.');
 }catch(e){
  aiProgress(0,'AI model could not be loaded (network or browser limitation). Manual brush tools below still work fully.');
  toast('AI unavailable right now — use the erase brush to remove the background manually.');
 }finally{$('btnAI').disabled=false;}
});

/* ---------- quality checker ---------- */
function laplacianVariance(gray,w,h){
 let sum=0,sum2=0,n=0;
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
  const i=y*w+x;
  const v=gray[i-1]+gray[i+1]+gray[i-w]+gray[i+w]-4*gray[i];
  sum+=v;sum2+=v*v;n++;
 }
 const mean=sum/n;return sum2/n-mean*mean;
}
$('btnQuality').addEventListener('click',async()=>{
 if(!state.src){toast('Upload a photo first.');return;}
 const px=exportPx(),s=curSizeMm();
 const img=renderPhoto(px.w,px.h,{flatten:true});
 /* effective source resolution inside the crop */
 const t=transformFor(px.w,px.h);
 const effDpi=Math.round((px.w/t.scale)/ (s.w/MM_PER_IN));
 const small=document.createElement('canvas');
 const sw=300,sh=Math.max(2,Math.round(300*px.h/px.w));small.width=sw;small.height=sh;
 small.getContext('2d').drawImage(img,0,0,sw,sh);
 const d=small.getContext('2d').getImageData(0,0,sw,sh).data;
 const gray=new Float32Array(sw*sh);let bright=0;
 for(let i=0;i<sw*sh;i++){gray[i]=0.299*d[i*4]+0.587*d[i*4+1]+0.114*d[i*4+2];bright+=gray[i];}
 bright/=sw*sh;
 const blurVar=laplacianVariance(gray,sw,sh);
 /* background uniformity: border pixels */
 const border=[]; /* top edge + upper side edges = background region (bottom is clothing) */
 for(let x=0;x<sw;x++)border.push(gray[x],gray[sw+x]);
 for(let y=0;y<sh*0.55;y++){border.push(gray[y*sw],gray[y*sw+1],gray[y*sw+sw-1],gray[y*sw+sw-2]);}
 const bMean=border.reduce((a,b)=>a+b,0)/border.length;
 const bStd=Math.sqrt(border.reduce((a,b)=>a+(b-bMean)*(b-bMean),0)/border.length);
 const jpgSize=await new Promise(r=>img.toBlob(b=>r(b?b.size:0),'image/jpeg',0.92));
 const items=[];
 const resOk=effDpi>=state.dpi*0.95,resWarn=effDpi>=150;
 items.push({level:resOk?'pass':resWarn?'warn':'review',title:'Resolution',
  text:'Output '+px.w+'×'+px.h+' px ('+s.w+'×'+s.h+' mm at '+state.dpi+' DPI). Your original photo provides about '+effDpi+' DPI of real detail'+(resOk?'.':resWarn?' — acceptable for most uses, but below your selected DPI.':' — too low; use a larger, closer original photo.')});
 items.push({level:blurVar>120?'pass':blurVar>35?'warn':'review',title:'Sharpness',
  text:'Blur score '+Math.round(blurVar)+' (higher is sharper). '+(blurVar>120?'Photo looks sharp.':blurVar>35?'Slightly soft — check focus around the eyes.':'Photo looks blurry — retake with a steady hand and good light.')});
 items.push({level:(bright>70&&bright<215)?'pass':'warn',title:'Brightness',
  text:'Average brightness '+Math.round(bright)+'/255. '+((bright>70&&bright<215)?'Exposure looks balanced.':bright<=70?'Photo is dark — raise Brightness/Exposure or retake in better light.':'Photo is very bright — lower Exposure to avoid washed-out skin.')});
 items.push({level:bStd<14?'pass':bStd<30?'warn':'review',title:'Background uniformity',
  text:'Edge variation score '+bStd.toFixed(1)+'. '+(bStd<14?'Background looks plain and even.':bStd<30?'Background is a little uneven — AI removal or the erase brush can clean it.':'Background looks busy or shadowed — replace it with a plain colour.')});
 items.push({level:'pass',title:'Output dimensions & file size',
  text:px.w+'×'+px.h+' px · estimated JPG size '+(jpgSize/1024).toFixed(0)+' KB at 92% quality.'});
 items.push({level:'warn',title:'Face position (guidance only)',
  text:'This tool does not run face detection. Use the on-photo guides: face centred, eyes on the green line, chin near the lower line, head filling about 70–80% of the height. '+(state.custom?'':('Requirement: '+state.preset.head+'.'))});
 const worst=items.some(i=>i.level==='review')?'review':items.some(i=>i.level==='warn')?'warn':'pass';
 const verdict=worst==='pass'?'✓ PASS — looks ready to download':worst==='warn'?'⚠ WARNING — usable, but review the notes below':'✕ NEEDS REVIEW — fix the flagged items first';
 $('qualityOut').innerHTML='<div class="verdict">'+verdict+'</div><ul class="check-list">'+
  items.map(i=>'<li><span class="pill '+i.level+'">'+(i.level==='pass'?'PASS':i.level==='warn'?'WARN':'REVIEW')+'</span><span><b>'+i.title+':</b> '+i.text+'</span></li>').join('')+
  '</ul><p class="kbd-hint">These checks measure common technical problems only. They cannot guarantee acceptance — the issuing authority makes the final decision.</p>';
});

/* ---------- print studio ---------- */
const PAPERS={'4x6':{w:101.6,h:152.4,label:'4×6 inch'},'5x7':{w:127,h:177.8,label:'5×7 inch'},
 a4:{w:210,h:297,label:'A4'},letter:{w:215.9,h:279.4,label:'US Letter'}};
function paperMm(){
 const v=$('paper').value;
 if(v==='custom')return{w:Math.max(40,+$('paperW').value||100),h:Math.max(40,+$('paperH').value||150),label:'custom paper'};
 return PAPERS[v];
}
function sheetLayout(){
 const paper=paperMm(),s=curSizeMm();
 const margin=Math.max(0,+$('margin').value||0),spacing=Math.max(0,+$('spacing').value||0);
 const cols=Math.max(0,Math.floor((paper.w-2*margin+spacing)/(s.w+spacing)));
 const rows=Math.max(0,Math.floor((paper.h-2*margin+spacing)/(s.h+spacing)));
 return{paper,s,margin,spacing,cols,rows,max:cols*rows};
}
function renderSheet(dpi){
 const L=sheetLayout();
 const W=mmToPx(L.paper.w,dpi),H=mmToPx(L.paper.h,dpi);
 const sheet=document.createElement('canvas');sheet.width=W;sheet.height=H;
 const x=sheet.getContext('2d');x.fillStyle='#ffffff';x.fillRect(0,0,W,H);
 if(!state.src||L.max===0)return{sheet,layout:L};
 const pw=mmToPx(L.s.w,dpi),ph=mmToPx(L.s.h,dpi);
 const photo=renderPhoto(pw,ph,{flatten:true});
 const copies=Math.min(+$('copies').value,L.max);
 const usedCols=Math.min(L.cols,copies),usedRows=Math.ceil(copies/L.cols);
 const gridW=usedCols*L.s.w+(usedCols-1)*L.spacing,gridH=usedRows*L.s.h+(usedRows-1)*L.spacing;
 const startX=(L.paper.w-gridW)/2,startY=(L.paper.h-gridH)/2;
 for(let i=0;i<copies;i++){
  const col=i%L.cols,row=Math.floor(i/L.cols);
  const dx=mmToPx(startX+col*(L.s.w+L.spacing),dpi),dy=mmToPx(startY+row*(L.s.h+L.spacing),dpi);
  x.drawImage(photo,dx,dy,pw,ph);
  if($('cutGuides').checked){
   x.save();x.strokeStyle='rgba(120,130,150,.9)';x.lineWidth=Math.max(1,dpi/150);x.setLineDash([dpi/25,dpi/35]);
   x.strokeRect(dx,dy,pw,ph);x.restore();
  }
 }
 return{sheet,layout:L};
}
function updatePrint(){
 const L=sheetLayout();
 $('copiesMax').textContent=L.max?'(max '+L.max+' fit on this paper)':'(photo does not fit this paper)';
 if(+$('copies').value>L.max&&L.max>0){$('copies').value=L.max;$('copiesVal').textContent=L.max;}
 const{sheet}=renderSheet(110);
 const pv=$('sheetPreview');pv.width=sheet.width;pv.height=sheet.height;
 pv.getContext('2d').drawImage(sheet,0,0);
 if(!state.src){$('printInfo').textContent='Upload a photo to build your print sheet. '+L.paper.label+' paper fits up to '+L.max+' copies of '+L.s.w+'×'+L.s.h+' mm.';return;}
 const px=exportPx(),t=transformFor(px.w,px.h);
 const effDpi=Math.round((px.w/t.scale)/(L.s.w/MM_PER_IN));
 $('printInfo').innerHTML='Sheet: <b>'+L.paper.label+'</b> ('+L.paper.w+'×'+L.paper.h+' mm) · <b>'+Math.min(+$('copies').value,L.max)+' copies</b> of '+L.s.w+'×'+L.s.h+' mm · exported at 300 DPI ('+mmToPx(L.paper.w,300)+'×'+mmToPx(L.paper.h,300)+' px). '+
  (effDpi>=285?'Your original photo has enough detail for a genuine 300 DPI print.':
   'Honest note: your original photo provides about '+effDpi+' DPI of real detail, so the 300 DPI sheet will be upscaled — print quality may look soft. A larger original photo will print sharper.');
}
['paper','paperW','paperH','margin','spacing','cutGuides'].forEach(id=>$(id).addEventListener('input',()=>{
 $('paperCustom').classList.toggle('hidden',$('paper').value!=='custom');updatePrint();
}));
$('copies').addEventListener('input',e=>{$('copiesVal').textContent=e.target.value;updatePrint();});

/* ---------- export ---------- */
function downloadBlob(blob,name){
 const url=URL.createObjectURL(blob);
 const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),4000);
}
function canvasBlob(c,type,q){return new Promise(r=>c.toBlob(r,type,q));}
async function jpegWithTarget(canvas,quality,targetKb){
 let blob=await canvasBlob(canvas,'image/jpeg',quality);
 if(!targetKb||blob.size<=targetKb*1024)return blob;
 let lo=0.3,hi=quality,best=blob;
 for(let i=0;i<9;i++){
  const mid=(lo+hi)/2,b=await canvasBlob(canvas,'image/jpeg',mid);
  if(b.size<=targetKb*1024){best=b;lo=mid;}else hi=mid;
 }
 return best;
}
/* Minimal PDF writer embedding a JPEG (DCTDecode) at exact physical size. */
function makePdf(jpegBytes,imgW,imgH,pageWmm,pageHmm){
 const pw=(pageWmm/MM_PER_IN*72).toFixed(2),ph=(pageHmm/MM_PER_IN*72).toFixed(2);
 const enc=new TextEncoder();const chunks=[];let len=0;const offsets=[];
 const push=b=>{chunks.push(b);len+=b.length;};
 const pushStr=s=>push(enc.encode(s));
 pushStr('%PDF-1.4\n');
 const obj=(n,body)=>{offsets[n]=len;pushStr(n+' 0 obj\n');if(typeof body==='string')pushStr(body);else push(body);pushStr('\nendobj\n');};
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
 obj(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
 obj(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pw+' '+ph+'] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
 offsets[4]=len;
 pushStr('4 0 obj\n<< /Type /XObject /Subtype /Image /Width '+imgW+' /Height '+imgH+
  ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpegBytes.length+' >>\nstream\n');
 push(jpegBytes);pushStr('\nendstream\nendobj\n');
 const content='q '+pw+' 0 0 '+ph+' 0 0 cm /Im0 Do Q';
 obj(5,'<< /Length '+content.length+' >>\nstream\n'+content+'\nendstream');
 const xrefPos=len;
 let xref='xref\n0 6\n0000000000 65535 f \n';
 for(let i=1;i<=5;i++)xref+=String(offsets[i]).padStart(10,'0')+' 00000 n \n';
 pushStr(xref+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xrefPos+'\n%%EOF');
 return new Blob(chunks,{type:'application/pdf'});
}
async function exportCanvas(canvas,format,quality,targetKb,baseName,pageWmm,pageHmm){
 if(format==='png'){downloadBlob(await canvasBlob(canvas,'image/png'),baseName+'.png');return;}
 const jpg=await jpegWithTarget(canvas,quality,targetKb);
 if(format==='jpg'){downloadBlob(jpg,baseName+'.jpg');return;}
 const bytes=new Uint8Array(await jpg.arrayBuffer());
 downloadBlob(makePdf(bytes,canvas.width,canvas.height,pageWmm,pageHmm),baseName+'.pdf');
}
function baseName(){return 'passport-photo-'+(state.custom?'custom':state.preset.id);}
$('expQuality').addEventListener('input',e=>$('expQualityVal').textContent=e.target.value);
$('expCustomToggle').addEventListener('change',e=>$('expCustomBox').classList.toggle('hidden',!e.target.checked));
$('btnDownload').addEventListener('click',async()=>{
 if(!state.src){toast('Upload a photo first.');return;}
 const format=$('expFormat').value,s=curSizeMm();
 let w,h,pageW=s.w,pageH=s.h;
 if($('expCustomToggle').checked){w=Math.max(50,+$('expW').value||413);h=Math.max(50,+$('expH').value||531);pageW=w/state.dpi*MM_PER_IN;pageH=h/state.dpi*MM_PER_IN;}
 else{const px=exportPx();w=px.w;h=px.h;}
 if(format!=='png'&&state.bgColor==='transparent')toast('JPG/PDF cannot be transparent — background flattened to white. Use PNG for transparency.');
 const img=renderPhoto(w,h,{flatten:format!=='png'});
 await exportCanvas(img,format,+$('expQuality').value/100,+$('expTargetKb').value||0,baseName(),pageW,pageH);
 toast('Downloaded '+w+'×'+h+' px '+format.toUpperCase()+'.');
});
async function downloadSheet(format){
 if(!state.src){toast('Upload a photo first.');return;}
 const{sheet,layout}=renderSheet(300);
 await exportCanvas(sheet,format,0.95,0,baseName()+'-sheet',layout.paper.w,layout.paper.h);
 toast('Print sheet downloaded ('+sheet.width+'×'+sheet.height+' px, 300 DPI). Print at 100% / actual size.');
}
$('btnSheetJpg').addEventListener('click',()=>downloadSheet('jpg'));
$('btnSheetPng').addEventListener('click',()=>downloadSheet('png'));
$('btnSheetPdf').addEventListener('click',()=>downloadSheet('pdf'));
$('btnPrint').addEventListener('click',()=>{
 if(!state.src){toast('Upload a photo first.');return;}
 const{sheet}=renderSheet(300);
 const url=sheet.toDataURL('image/jpeg',0.95);
 const win=window.open('','_blank');
 if(!win){toast('Pop-up blocked — download the PDF sheet and print that instead.');return;}
 const L=sheetLayout();
 win.document.write('<title>Passport photo sheet</title><style>@page{size:'+L.paper.w+'mm '+L.paper.h+'mm;margin:0}body{margin:0}img{width:'+L.paper.w+'mm;height:'+L.paper.h+'mm;display:block}</style><img src="'+url+'" onload="setTimeout(()=>window.print(),300)">');
 win.document.close();
});

/* ---------- init ---------- */
(function init(){
 const params=new URLSearchParams(location.search);
 const wanted=params.get('preset');
 state.preset=window.PRESETS.find(p=>p.id===wanted)||window.PRESETS.find(p=>p.id==='pk-passport');
 renderPresetList();updateSpec();syncControls();setBrush('move');updatePrint();
 window.__app={state,renderPhoto,renderSheet,selectPreset,exportPx,curSizeMm,sheetLayout};
})();
