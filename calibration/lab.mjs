import {demo,session,sample,csv,nearest,ranges,replay,positive,score,search} from './analysis.mjs'
const $=id=>document.getElementById(id),video=$('video'),chart=$('chart')
const put=(id,s)=>$(id).textContent=s
const message=(s,err=false,id='message')=>{put(id,s);$(id).classList.toggle('bad',err)}
const note=(s,err=false)=>message(s,err,'notice')
const fixed=(n,d=2)=>n.toFixed(d)
const percent=n=>n==null?'—':fixed(n*100,1)+'%'
const wording=v=>v==null?'缺資料':v?'提醒':'無'
const groupName=g=>g==='fit'?'調參':'驗證'
const seconds=(r)=>r.ms/1000+offset
let rows=[],labels=[],clips=[],actual,choice,offset=0,locked=false,synthetic=false,recording=false,reader,source='',movieURL='',t=0,playing=false,lastTick=0
let frame=0,stats=[],bad=0
const hasMovie=()=>!!movieURL&&Number.isFinite(video.duration)&&video.readyState>=1
const duration=()=>hasMovie()?video.duration:rows.length?Math.max(0,seconds(rows.at(-1))):0
const safeReplace=()=>synthetic||!(rows.length||labels.length)||confirm('將取代這次的紀錄與標註。已經存好需要的 CSV 嗎？')
const help='Mac 請用 Chrome 並關閉序列監控。先錄影再連接，或載入含 ms、sync 的新版紀錄。'
put('help','serial' in navigator?help:'此瀏覽器沒有 Web Serial，可匯入紀錄。USB 直連請用電腦版 Chrome。')
function download(name,text){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob(['\ufeff'+text],{type:'text/csv;charset=utf-8'}))
  a.download=(synthetic?'demo-':'uno-')+name+'.csv'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function controls(){
  for(const id of ['data','movie','demo','clear','importLabels'])$(id).disabled=recording
  $('connect').disabled=!('serial' in navigator)
  put('connect',recording?'停止並保留記錄':'連接 Uno 並記錄')
  $('saveRaw').disabled=rows.length<2
  $('align').disabled=!hasMovie()||!rows.length||recording
  $('apply').disabled=$('align').disabled
  $('pose').disabled=!hasMovie()||loadingPose
  $('add').disabled=recording||!locked
  $('exportLabels').disabled=!labels.length
  $('report').disabled=!clips.some(c=>c.ok)
  $('tune').disabled=!clips.some(c=>c.ok&&c.group==='fit'&&c.y)||!clips.some(c=>c.ok&&c.group==='fit'&&!c.y)
  for(const id of ['play','prev','next','seek'])$(id).disabled=recording||!duration()
  put('source',synthetic?'合成示範 · 非實測':(source||'待匯入')+(rows.length?' · '+rows.length+' 筆':''))
  put('aligned',recording?'USB 記錄中':locked?'已對齊 · '+fixed(offset,3)+' s':rows.length&&!hasMovie()?'感測時間軸':'尚未對齊')
  $('offset').value=fixed(offset,3)
  const stamps=[1,2,3].map(p=>rows.find(r=>r.sync===p)?.ms??'—')
  put('anchor',rows.length?'三閃 ms　'+stamps.join(' / ')+'　·　時間差＝影片秒數 − Uno 秒數':'影片秒數 ＝ Uno 毫秒 ÷ 1000 ＋ 時間差')
  const gaps=rows.reduce((n,r,i)=>n+Number(i>0&&r.ms-rows[i-1].ms>150),0)
  put('coverage',rows.length?'感測涵蓋 '+fixed(seconds(rows[0]))+' – '+fixed(seconds(rows.at(-1)))+' 秒　·　斷點 '+gaps+'　·　略過異常列 '+bad+'　·　點圖跳轉':'請匯入感測紀錄或試用示範資料。')
}
function pause(){playing=false;video.pause();put('play','播放');cancelAnimationFrame(frame)}
function jump(x){
  pause();t=Math.max(0,Math.min(x,duration()))
  if(hasMovie())video.currentTime=t
  draw()
}
function tick(now){
  if(!playing)return
  if(hasMovie())t=video.currentTime
  else t=Math.min(duration(),t+(now-lastTick)/1000)
  lastTick=now;draw()
  if(t>=duration()||video.ended&&hasMovie())pause()
  else frame=requestAnimationFrame(tick)
}
$('play').onclick=async()=>{
  if(playing)return pause()
  if(t>=duration())jump(0)
  try{if(hasMovie())await video.play()}catch{return message('無法播放。請轉成 H.264 MP4 後再試。',true)}
  playing=true;put('play','暫停');lastTick=performance.now();frame=requestAnimationFrame(tick)
}
$('seek').oninput=e=>jump(+e.target.value)
$('prev').onclick=()=>jump(t-1/30)
$('next').onclick=()=>jump(t+1/30)
chart.onclick=e=>jump((e.clientX-chart.getBoundingClientRect().left-32)/(chart.clientWidth-46)*duration())
function plot(){
  const w=chart.clientWidth,h=chart.clientHeight,z=window.devicePixelRatio||1,d=duration()||1
  if(chart.width!==Math.round(w*z)||chart.height!==Math.round(h*z)){chart.width=Math.round(w*z);chart.height=Math.round(h*z)}
  const c=chart.getContext('2d');c.setTransform(z,0,0,z,0,0);c.clearRect(0,0,w,h)
  const x=v=>32+v/d*(w-46),low=Math.min(-20,Math.floor(minAngle/20)*20),high=Math.max(100,Math.ceil(maxAngle/20)*20)
  const y=v=>10+(high-v)/(high-low)*(h-36)
  c.font='11px system-ui';c.fillStyle='#5b746f';c.textAlign='right'
  for(const v of [low,0,40,high]){
    c.fillText(v,26,y(v)+4);c.fillStyle=v===40?'#d1bd92':'#e0e9e6';c.fillRect(32,y(v),w-46,1);c.fillStyle='#5b746f'
  }
  const ticks=w<500?4:8;c.textAlign='center'
  for(let i=0;i<=ticks;i++)c.fillText(fixed(d*i/ticks,d<10?1:0),x(d*i/ticks),h-4)
  c.save();c.beginPath();c.rect(32,0,w-46,h-16);c.clip()
  for(const l of labels){c.fillStyle=l.y?'#fce7d4':'#dff1e7';c.fillRect(x(l.a),2,x(l.b)-x(l.a),6)}
  if(!hasMovie()||locked){
    const step=Math.max(1,Math.floor(rows.length/(w*3)))
    for(const [k,color] of [['waist','#b86b29'],['upper','#6761bb'],['pct','#007459']]){
      c.strokeStyle=color;c.lineWidth=k==='pct'?2.4:1.6;c.beginPath()
      for(let i=0;i<rows.length;i+=step){
        const r=rows[i],px=x(seconds(r))
        if(k==='pct'&&r.state===2){c.fillStyle='#c64c4020';c.fillRect(px,10,Math.max(1,x(step*.05)-x(0)),h-35)}
        if(!i||r.ms-rows[i-step].ms>150*step)c.moveTo(px,y(r[k]))
        else c.lineTo(px,y(r[k]))
      }
      c.stroke()
    }
  }
  c.fillStyle='#173e39';c.fillRect(x(t)-1,0,2,h-19);c.restore()
}
let minAngle=0,maxAngle=0
function bounds(r){minAngle=Math.min(minAngle,r.upper,r.waist);maxAngle=Math.max(maxAngle,r.upper,r.waist)}
function draw(){
  $('seek').max=duration();$('seek').value=t;put('clock',fixed(t)+' / '+fixed(duration())+' s')
  const r=hasMovie()&&!locked?null:nearest(rows,(t-offset)*1000)
  for(const k of ['upper','waist','pct'])put(k,r?(k==='pct'?r.pct+'%':fixed(r[k],1)+'°'):'—')
  put('phase',r?['正常','計時','提醒'][r.state]:'—')
  put('motor',r?'PWM '+r.pwm+'　·　'+r.ms+' ms'+(r.sync?'　● 第 '+r.sync+' 閃':''):'')
  if(!hasMovie()){
    const p=(r?.upper||0)*Math.PI/180,b=(r?.waist||0)*Math.PI/180
    const u=220+35*(Math.sin(p)+Math.sin(b)),v=140-35*(Math.cos(p)+Math.cos(b))
    const hx=u+6+26*Math.sin(p),hy=v-26*Math.cos(p)
    $('back').setAttribute('d','M220 140 Q'+(220+35*Math.sin(b))+' '+(140-35*Math.cos(b))+' '+u+' '+v+' L'+hx+' '+hy)
    $('arm').setAttribute('d','M'+u+' '+v+'l15 37h36')
    for(const [id,x,y] of [['ear',hx-3,hy],['head',hx,hy],['shoulder',u,v]]){$(id).setAttribute('cx',x);$(id).setAttribute('cy',y)}
    put('caption',synthetic?'合成姿勢示意 · 非人體量測':rows.length?'感測角度示意 · 尚未載入影片':'手機側拍 · 耳、肩、髖與 L 燈入鏡')
  }
  plot();paintPose()
}
new ResizeObserver(plot).observe(chart)
function resetRows(list,name,skipped=0){
  pause();rows=list;labels=[];locked=false;source=name;bad=skipped;synthetic=false
  minAngle=maxAngle=0;rows.forEach(bounds)
  offset=hasMovie()?0:-(rows[0]?.ms||0)/1000
  t=hasMovie()?video.currentTime:0;note('');message('');evaluate()
}
function removeMovie(){
  pause();stopPose();video.removeAttribute('src');video.load()
  if(movieURL)URL.revokeObjectURL(movieURL)
  movieURL='';video.hidden=true;$('placeholder').hidden=false
}
$('clear').onclick=()=>{if(safeReplace()){removeMovie();resetRows([],'')}}
$('demo').onclick=()=>{
  if(!safeReplace())return
  removeMovie();const d=demo();resetRows(d.rows,'');synthetic=locked=true;labels=d.labels
  t=20;message('合成示範已對齊。試著播放、點選片段，再搜尋參數。開始真人測試前請清空。');evaluate()
}
$('data').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f||!safeReplace())return
  try{
    const data=session(await f.text())
    if(recording)return
    resetRows(data.rows,f.name,data.malformed)
    message(hasMovie()?'請對齊閃燈。':'已載入感測資料，請匯入同一次的影片。')
  }catch(err){message(err.message,true)}
}
$('movie').onchange=e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return
  if(!synthetic&&labels.length&&!confirm('更換影片會清除舊標註，繼續嗎？'))return
  if(synthetic)resetRows([],'')
  removeMovie();labels=[];locked=false;offset=0;t=0;evaluate()
  movieURL=URL.createObjectURL(f);video.src=movieURL
  message('載入影片中…')
}
video.onloadedmetadata=()=>{
  if(!hasMovie())return
  video.hidden=false;$('placeholder').hidden=true;controls();draw()
  message('影片 '+fixed(video.duration)+' 秒。'+(rows.length?'請找出同步閃燈。':'請匯入感測 CSV。'))
}
video.onerror=()=>{
  if(!movieURL)return
  removeMovie();offset=-(rows[0]?.ms||0)/1000;t=0;locked=false;labels=[];evaluate()
  message('無法解碼此影片，請轉成 H.264 MP4。MOV 支援依編碼與瀏覽器而定。',true)
}
video.onseeked=()=>{t=video.currentTime;draw()}
video.onloadeddata=()=>draw()
$('saveRaw').onclick=()=>download('samples',(synthetic?'# synthetic-demo\n':'')+csv(rows))
function align(value){
  if(!Number.isFinite(value)||!hasMovie()||!rows.length||rows[0].ms/1000+value>=duration()||rows.at(-1).ms/1000+value<=0)
    return message('沒有重疊時間，請檢查影片與時間差。',true)
  pause();offset=value;locked=true;message('已對齊。請回放確認三閃與動作時間，若偏移可微調時間差。');evaluate()
}
$('align').onclick=()=>{
  const r=rows.find(r=>r.sync===+$('pulse').value)
  if(!r)return message('找不到這次閃燈的時間，請選其他閃燈或手動輸入時間差。',true)
  align(Math.round(video.currentTime*1000-r.ms)/1000)
}
$('apply').onclick=()=>align(Math.round($('offset').valueAsNumber*1000)/1000)

// Opening a serial port may reset an Uno. Preserve the completed run on re-calibration.
$('connect').onclick=async()=>{
  if(recording){await reader?.cancel().catch(()=>{});return}
  if(!safeReplace())return
  let port,opened=false,endMessage=''
  try{
    $('connect').disabled=true
    port=await navigator.serial.requestPort()
    await port.open({baudRate:115200});opened=true
    reader=port.readable.getReader()
    recording=true;removeMovie();resetRows([],'Uno R3')
    message('正在等候資料。若未開始校正，請按 D2，先坐直。')
    const decoder=new TextDecoder()
    let buffer='',last=0
    capture:while(true){
      const {value,done}=await reader.read()
      if(done)break
      const lines=(buffer+decoder.decode(value,{stream:true})).split('\n')
      buffer=lines.pop()
      if(buffer.length>4096)throw Error('序列格式異常，請確認使用新版 115200 韌體。')
      for(let line of lines){
        line=line.trim()
        if(/FAILED|FAULT/.test(line)){
          if(rows.length){endMessage='感測器發生錯誤，已保留錯誤前的資料。';break capture}
          message('校正失敗，檢查接線與姿勢後按 D2。'+line,true);continue
        }
        if(line.startsWith('Calibrate: sit')){
          if(rows.length){endMessage='偵測到重新校正，已保留上一段。請存檔並重新連接。';break capture}
          message('校正 1 / 2　坐直，直到短震一次。');continue
        }
        if(line.startsWith('Calibrate: now'))message('校正 2 / 2　駝背，直到短震兩次。')
        if(!line.startsWith('upper='))continue
        const r=sample(line)
        if(!r){bad++;message('讀值沒有正確時間戳或欄位。請上傳最新的 Uno 實機程式。',true);continue}
        if(rows.length&&r.ms<=rows.at(-1).ms){endMessage='Uno 時間已重設，請存檔後重新連接。';break capture}
        if(!rows.length){offset=-r.ms/1000;message('記錄中，請拍到三次短閃，再依序做測試動作。')}
        rows.push(r);bounds(r);t=seconds(r)
        if(performance.now()-last>150){last=performance.now();controls();draw()}
      }
    }
  }catch(err){
    if(err.name!=='NotFoundError')endMessage='連線中止或無法連接。請關閉序列監控並確認 USB。'+err.message
  }finally{
    if(reader){reader.releaseLock();reader=null}
    if(opened){
      await port.close().catch(()=>{});recording=false;evaluate()
      if(!endMessage)message(rows.length?'已停止，請先存感測 CSV，再匯入手機影片。':'未收到有效資料，請檢查程式與接線。',!rows.length)
    }
    if(endMessage)message(endMessage,true)
    controls()
  }
}
window.addEventListener('beforeunload',e=>{if(!synthetic&&(recording||labels.length||rows.length)){e.preventDefault();e.returnValue=true}})

let detector=null,loadingPose=false,showPose=false,lastPose=-1
const overlay=$('overlay')
function stopPose(){
  showPose=false;overlay.hidden=true;lastPose=-1
  put('pose','顯示影片骨架');put('poseInfo','選用 · 耳肩髖側面參考')
}
$('pose').onclick=async()=>{
  if(showPose){stopPose();return}
  try{
    if(!detector){
      loadingPose=true;controls();put('poseInfo','載入 MediaPipe 模型中…')
      const {PoseLandmarker,FilesetResolver}=await import('../vision/vision_bundle.mjs')
      const files=await FilesetResolver.forVisionTasks(new URL('../vision',document.baseURI).href)
      const res=await fetch('https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',{credentials:'omit',referrerPolicy:'no-referrer'})
      if(!res.ok)throw Error('HTTP '+res.status)
      const bytes=new Uint8Array(await res.arrayBuffer())
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
      if(hash!=='59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a')throw Error('模型校驗失敗')
      detector=await PoseLandmarker.createFromOptions(files,{baseOptions:{modelAssetBuffer:bytes,delegate:'CPU'},runningMode:'IMAGE',numPoses:1})
    }
    if(!hasMovie())return
    showPose=true;overlay.hidden=false;put('pose','隱藏影片骨架');paintPose()
  }catch(e){stopPose();put('poseInfo','無法載入模型，仍可手動標註。'+e.message)}
  finally{loadingPose=false;controls()}
}
function paintPose(){
  if(!showPose||video.readyState<2||video.seeking||Math.abs(lastPose-t)<(playing ? .1 : .001))return
  lastPose=t
  try{
    const scale=Math.min(1,1024/Math.max(video.videoWidth,video.videoHeight))
    overlay.width=video.videoWidth*scale;overlay.height=video.videoHeight*scale
    const c=overlay.getContext('2d'),points=detector.detect(video).landmarks[0]
    const quality=i=>points?.[i]?.visibility??0
    const side=[[7,11,23],[8,12,24]].sort((a,b)=>Math.min(...b.map(quality))-Math.min(...a.map(quality)))[0]
    if(Math.min(...side.map(quality))<.5){put('poseInfo','耳、肩或髖不清楚，請手動確認');return}
    const xy=i=>[points[i].x*overlay.width,points[i].y*overlay.height]
    const [ear,shoulder,hip]=side.map(xy)
    c.lineWidth=Math.max(3,overlay.height*.006);c.strokeStyle='#6affcb';c.fillStyle='#ffbb57'
    for(const [a,b] of [[side[0],side[1]],[side[1],side[2]],[11,12],[23,24],[11,23],[12,24],[11,13],[13,15],[12,14],[14,16],[23,25],[25,27],[24,26],[26,28]]){
      if(Math.min(quality(a),quality(b))<.5)continue
      c.beginPath();c.moveTo(...xy(a));c.lineTo(...xy(b));c.stroke()
    }
    for(const p of [ear,shoulder,hip]){c.beginPath();c.arc(...p,c.lineWidth*1.6,0,Math.PI*2);c.fill()}
    const angle=Math.atan2(Math.abs(shoulder[0]-hip[0]),hip[1]-shoulder[1])*180/Math.PI
    put('poseInfo','肩髖線偏離垂直 '+fixed(angle,1)+'° · 僅供參考')
  }catch{stopPose();put('poseInfo','影像辨識失敗，仍可手動標註。')}
}
function cell(tr,v){const td=tr.insertCell();td.textContent=v;return td}
function button(td,name,fn){const b=document.createElement('button');b.textContent=name;b.onclick=fn;td.append(b)}
function evaluate(tune=false){
  clips=ranges(rows,labels,offset)
  actual=replay(rows,null);choice=tune?search(rows,clips):null
  const p=choice?.p
  put('recommend',p?'候選設定　觸發 '+p.enter+'%　復位 '+p.exit+'%　持續 '+p.hold+' 秒。只供比較，未寫入 Uno。':'調參組至少要有一段應提醒和一段不應提醒，再按搜尋。')
  $('clips').replaceChildren()
  if(!clips.length){const td=cell($('clips').insertRow(),'尚無片段。請先對齊時間，或試用示範資料。');td.colSpan=7}
  for(const [i,l] of clips.entries()){
    const tr=$('clips').insertRow()
    button(tr.insertCell(),fixed(l.a)+' – '+fixed(l.b),()=>jump(l.a))
    cell(tr,l.name);cell(tr,groupName(l.group));cell(tr,l.y?'應提醒':'不應提醒')
    for(const hits of [actual,choice?.hits]){
      if(!hits){cell(tr,'—');continue}
      const v=positive(l,hits),td=cell(tr,wording(v))
      if(v!==!!l.y)td.className='bad'
    }
    const td=tr.insertCell()
    button(td,'切組',()=>{labels[i].group=l.group==='fit'?'test':'fit';evaluate()})
    button(td,'刪除',()=>{labels.splice(i,1);evaluate()})
  }
  $('scores').replaceChildren();stats=[]
  for(const group of ['fit','test'])for(const [name,hits] of [['Uno',actual],['候選',choice?.hits]]){
    if(!hits)continue
    const s=score(clips,hits,group),tr=$('scores').insertRow()
    for(const v of [groupName(group),name,s.n,percent(s.accuracy),percent(s.recall),percent(s.fpr),s.fn,s.fp])cell(tr,v)
    stats.push([group,name,s.n,s.tp,s.tn,s.fp,s.fn,s.accuracy,s.recall,s.fpr,s.balanced,...(name==='Uno'?['','','']:[p.enter,p.exit,p.hold])])
  }
  controls();draw()
}
$('in').onclick=()=>{$('from').value=fixed(t,3)}
$('out').onclick=()=>{$('to').value=fixed(t,3)}
$('action').onchange=()=>{$('expected').value=$('action').value.includes('駝背')?'1':'0'}
function validate(l,list){
  if(!locked)throw Error('請先對齊感測器與影片。')
  if(!Number.isFinite(l.a)||!Number.isFinite(l.b)||l.a<0||l.b>duration()+.001||l.b-l.a<.5)throw Error('請選擇影片範圍內至少 0.5 秒的片段。')
  if(list.some(o=>l.a<o.b&&l.b>o.a))throw Error('片段重疊，請調整時間，避免同一段重複計分。')
  if(!['fit','test'].includes(l.group)||![0,1].includes(l.y)||![...$('action').options].some(o=>o.value===l.name))throw Error('標註格式錯誤。')
}
$('add').onclick=()=>{
  const l={a:$('from').valueAsNumber,b:$('to').valueAsNumber,name:$('action').value,y:+$('expected').value,group:$('group').value}
  try{validate(l,labels);labels.push(l);labels.sort((a,b)=>a.a-b.a);evaluate()
    note(ranges(rows,[l],offset)[0].ok?'已加入片段。':'已標示缺資料，不計入評分。')
  }catch(err){note(err.message,true)}
}
$('tune').onclick=()=>evaluate(true)
const labelHeader='start_s,end_s,action,expected,group,offset_s,actual,candidate,source'
$('exportLabels').onclick=()=>download('labels',[labelHeader,...clips.map(l=>[l.a,l.b,l.name,l.y,l.group,offset,
  l.ok?+positive(l,actual):'',choice&&l.ok?+positive(l,choice.hits):'',synthetic?'demo':'recording'].join(','))].join('\n'))
$('importLabels').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return
  try{
    const [head,...body]=(await f.text()).trim().split(/\r?\n/)
    if(head!==labelHeader||!body.length)throw Error('請匯入本頁輸出的標註 CSV。')
    const list=[]
    for(const line of body){
      const [a,b,name,y,group,d,,,kind]=line.split(',')
      if(!a||!b||!y||!d||Number(d)!==offset||kind!==(synthetic?'demo':'recording'))throw Error('來源或時間差不同，請確認使用同一段資料並先套用 CSV 的 offset_s。')
      const l={a:+a,b:+b,name,y:+y,group};validate(l,list);list.push(l)
    }
    if(labels.length&&!confirm('用匯入的標註取代現有片段？'))return
    labels=list;evaluate();note('已載入 '+list.length+' 個片段。')
  }catch(err){note(err.message,true)}
}
$('report').onclick=()=>download('report',['source,group,method,n,tp,tn,fp,fn,accuracy,recall,false_positive_rate,balanced_accuracy,enter_pct,exit_pct,hold_s',...stats.map(s=>[synthetic?'demo':'recording',...s].join(','))].join('\n'))
evaluate()
$('workspace').removeAttribute('inert')
$('loading').remove()
