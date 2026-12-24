import { useEffect, useState } from 'react'
import { clothes, outlook } from '@/lib/packing/outfits'
import { added, checked, type Change } from '@/lib/packing/changes'
import type { PackingRow } from '@/lib/packing/rows'
import { nycTrip } from './nycTrip'

export function useWardrobe(enabled:boolean) {
  const [days,setDays]=useState<ReturnType<typeof outlook>>([])
  useEffect(()=>{
    if(!enabled)return
    const {lat,lng,date}=nycTrip.arrival
    const controller=new AbortController()
    async function refresh(){
      try{
        const r=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&hourly=temperature_2m,precipitation_probability&temperature_unit=fahrenheit&timezone=America%2FNew_York&start_date=${date}&end_date=2026-12-27`,{signal:controller.signal})
        setDays(outlook((await r.json()).hourly))
      }catch{if(!controller.signal.aborted)setDays([])}
    }
    void refresh()
    const timer=setInterval(refresh,1800000)
    return ()=>{clearInterval(timer);controller.abort()}
  },[enabled])
  return days
}

export function Wardrobe({days,who,rows,save,extra,toggle}:{
  days:ReturnType<typeof outlook>;who:string;rows:PackingRow[];save:(changes:Change[],message:string)=>Promise<boolean>;extra:boolean;toggle:()=>void
}){
  const [index,select]=useState(0)
  const shelves=clothes(days,extra?2:1)
  const shelf=shelves[index]
  const relevant=rows.filter(r=>shelf.match.test(r.item)&&(!r.who||r.who===who))
  const personal=relevant.filter(r=>r.who===who)
  const covered=index===1?personal.some(r=>/coat|jacket/i.test(r.item)):personal.length>0
  return <div className="wardrobe">
    <div className="cubbies">{shelves.map((s,i)=><button key={s.name} type="button" aria-pressed={i===index} onClick={()=>select(i)}><span>{s.name}</span></button>)}</div>
    <div>
      <strong>Manhattan · Dec 24–27</strong>
      <div className="outlook">{days.length?days.map(d=><div key={d.day}>{d.day}<br/><b>{d.low}–{d.high}°F</b><br/>{d.wet}% precip.</div>):'Forecast unavailable · winter fallback'}</div>
      <h4>{who||'Everyone'} · {shelf.name}</h4>
      <p>{shelf.tip}</p>
      {index===2&&who&&!covered&&<button type="button" aria-pressed={extra} onClick={toggle}>Second spare {extra?'✓':'+'}</button>}
      {relevant.map(r=><div className="npRow" key={r.id}><label><input type="checkbox" checked={r.completed} onChange={()=>void save([checked(r,!r.completed)],r.completed?'Reopened.':'Checked off.')}/>{r.who||'Shared'} · {r.item}</label></div>)}
      {!who?<p>Choose a name above to plan their bag.</p>:!covered&&<><p>{shelf.item}</p><button type="button" className="npShare" onClick={()=>void save(added([shelf.item],who,rows),'Added for '+who+'.')}>+ Add for {who}</button></>}
    </div>
  </div>
}
