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
  const parts=clothes(days,extra?2:1)
  const selected=rows.filter(r=>r.who===who && who)
  const items=parts.map((part,i)=>({
    ...part, saved:selected.find(r=>i===1?/winter coat|light jacket/i.test(r.item):part.match.test(r.item))
  }))
  return <div className="tripPrep">
    <strong>Manhattan · Dec 24–27</strong>
    <p>{days.length?days.map(d=>d.day+' '+d.low+'–'+d.high+'°F · '+d.wet+'%').join('  /  ')+' (peak precipitation chance)':'Forecast unavailable · winter suggestions'}</p>
    <p>{parts[0].tip} {parts[1].tip}</p>
    {who?<><h4>{who} · Four days, three nights</h4>
      {!items[2].saved&&<button type="button" aria-pressed={extra} onClick={toggle}>Second spare {extra?'✓':'+'}</button>}
      {items.map(({name,item,saved})=><div className="npRow" key={name}>
        {saved?<label><input type="checkbox" checked={saved.completed} onChange={()=>void save([checked(saved,!saved.completed)],saved.completed?'Reopened.':'Checked off.')}/>{saved.item}</label>:
        <><span style={{flex:1}}>{item}</span><button type="button" aria-label={'Add '+name+' for '+who} onClick={()=>void save(added([item],who,rows),'Added for '+who+'.')}>+</button></>}
      </div>)}
      <p>Keep dry socks, headphones, snacks and the tablets within reach. Test downloads in airplane mode.</p>
    </>:<p>Choose a name above for quantities and checkoffs.</p>}
  </div>
}
