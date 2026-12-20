// Time is in Uno milliseconds until mapped into the video timeline.
export const keys=['ms','upper','waist','pct','pwm','state','sync']
export const header=keys.join(',')
export const defaults={enter:40,exit:20,hold:5}
export function sample(line){
  const fields=line.split(',')
  if(!line.includes('upper=')&&fields.length!==keys.length)return null
  const raw=line.includes('upper=') ? Object.fromEntries(Array.from(line.matchAll(/\b(\w+)=([^\s]+)/g),m=>[m[1],m[2]])) :
    Object.fromEntries(keys.map((k,i)=>[k,fields[i]]))
  const row={}
  for(const k of keys){
    if(!/^-?\d+(?:\.\d+)?$/.test(raw[k]))return null
    row[k]=Number(raw[k])
    if(!Number.isFinite(row[k]))return null
  }
  if(Math.abs(row.upper)>180||Math.abs(row.waist)>180)return null
  for(const [k,max] of Object.entries({ms:4294967295,pct:100,pwm:255,state:2,sync:3}))
    if(!Number.isInteger(row[k])||row[k]<0||row[k]>max)return null
  return row
}
export function session(text){
  const rows=[]
  let malformed=0,flash=0
  for(let line of text.split(/\r?\n/)){
    line=line.trim()
    if(!line||line===header)continue
    if(line==='# synthetic-demo')throw Error('這是合成資料。請按「試用示範資料」，避免與真人紀錄混用。')
    if(rows.length&&/Calibrate: sit/.test(line))throw Error('包含多次校正，請每次校正分開存檔。')
    const row=sample(line)
    if(!row){if(/upper=|^\d+,/.test(line))malformed++;continue}
    if(rows.length&&(row.ms<=rows.at(-1).ms||row.sync&&row.sync<flash))
      throw Error('時間倒退或重複，請一次只匯入一段連續記錄。')
    flash=Math.max(flash,row.sync)
    rows.push(row)
  }
  if(rows.length<2)throw Error('找不到有效時間戳。請用新版正式程式錄製，匯入本頁 CSV 或完整序列文字。')
  return {rows,malformed}
}
export function csv(rows){
  return [header,...rows.map(r=>keys.map(k=>r[k]).join(','))].join('\n')
}
export function indexAt(rows,ms){
  let l=0,h=rows.length
  while(l<h){const m=(l+h)>>1;if(rows[m].ms<ms)l=m+1;else h=m}
  return l
}
export function nearest(rows,ms){
  const i=indexAt(rows,ms),a=rows[i-1],b=rows[i]
  const r=a&&(!b||ms-a.ms<=b.ms-ms)?a:b
  return r&&Math.abs(r.ms-ms)<=75?r:null
}
// A clip is positive when alert state 2 occurs at least once, even between PWM breaths.
export function ranges(rows,labels,offset){
  return labels.map(l=>{
    const start=Math.round((l.a-offset)*1000),end=Math.round((l.b-offset)*1000)
    const i=indexAt(rows,start),j=indexAt(rows,end)
    let ok=i<j&&rows[i].ms-start<=100&&end-rows[j-1].ms<=100
    for(let k=i+1;k<j&&ok;k++)if(rows[k].ms-rows[k-1].ms>150)ok=false
    return {...l,i,j,ok}
  })
}
// Replay all samples, including rest periods, to retain hysteresis and the pending timer.
export function replay(rows,p){
  const hits=new Uint32Array(rows.length+1)
  let active=false,since=null
  for(let i=0;i<rows.length;i++){
    const r=rows[i]
    if(!p)active=r.state===2
    else{
      if(i&&r.ms-rows[i-1].ms>150){active=false;since=null}
      if(active){if(r.pct<=p.exit){active=false;since=null}}
      else if(r.pct<p.enter)since=null
      else if(since===null)since=r.ms
      else if(r.ms-since>=p.hold*1000)active=true
    }
    hits[i+1]=hits[i]+Number(active)
  }
  return hits
}
export const positive=(clip,hits)=>clip.ok?hits[clip.j]>hits[clip.i]:null
export function score(clips,hits,group){
  let tp=0,tn=0,fp=0,fn=0
  for(const c of clips)if(c.ok&&c.group===group){
    if(positive(c,hits))c.y?tp++:fp++
    else c.y?fn++:tn++
  }
  const n=tp+tn+fp+fn,recall=tp+fn?tp/(tp+fn):null,fpr=tn+fp?fp/(tn+fp):null
  return {n,tp,tn,fp,fn,accuracy:n?(tp+tn)/n:null,recall,fpr,balanced:recall===null||fpr===null?null:(recall+1-fpr)/2}
}
export function search(rows,clips){
  let best=null
  const fit=clips.filter(c=>c.ok&&c.group==='fit')
  if(!fit.some(c=>c.y)||!fit.some(c=>!c.y))return null
  for(const enter of [40,35,45,30,50,25,55,60,65])
    for(const exit of [20,15,25,10,30])if(exit<enter)
      for(const hold of [5,4,6,3]){
        const p={enter,exit,hold},hits=replay(rows,p),s=score(fit,hits,'fit')
        const delta=Math.abs(40-enter)/5+Math.abs(20-exit)/5+Math.abs(5-hold)
        if(!best||s.balanced>best.s.balanced||s.balanced===best.s.balanced&&delta<best.delta)best={p,hits,s,delta}
      }
  return best
}
export function demo(){
  const rows=[],labels=[]
  const poses=[['坐直',0,5],['駝背',1,70],['挺背前傾',0,12],['輕度駝背',1,37],['伸手',0,24],['自然駝背',1,57]]
  for(const [i,[name,y,level]] of poses.entries()){
    const t=3+i*12
    labels.push({a:t,b:t+9,name,y,group:i<4?'fit':'test'})
  }
  for(let ms=0;ms<=74000;ms+=50){
    const t=ms/1000,i=labels.findIndex(l=>t>=l.a&&t<l.b),d=i<0?0:Math.min(1,(t-labels[i].a)*2,(labels[i].b-t)*2)
    const pct=Math.round(3+(i<0?0:d*poses[i][2])+1.7*Math.sin(t*3))
    const waist=4+(i===2?26:i===4?17:-.07*pct)*d
    rows.push({ms,upper:+(waist+pct*.43).toFixed(1),waist:+waist.toFixed(1),pct,pwm:0,state:0,sync:[1,2,3].find(n=>ms>=1000+(n-1)*400&&ms<1200+(n-1)*400)||0})
  }
  const hits=replay(rows,defaults)
  let start=0
  rows.forEach((r,i)=>{
    if(hits[i+1]>hits[i]){
      if(rows[i-1]?.state!==2)start=r.ms
      const t=r.ms-start
      r.state=2;r.pwm=Math.round(245*Math.max(0,Math.min(t/1000,(2400-t)/1400)))
    }else if(r.pct>=40)r.state=1
  })
  return {rows,labels}
}
