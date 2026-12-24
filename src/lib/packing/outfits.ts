export interface Hourly { time:string[]; temperature_2m:number[]; precipitation_probability:number[] }
export function outlook(h:Hourly) {
  return ['Thu evening','Fri','Sat','Sun'].map((day,i)=>{
    const start=i===0?18:8, end=i===0?23:i===3?15:21
    const slots=Array.from({length:end-start+1},(_,j)=>h.time.indexOf('2026-12-'+(24+i)+'T'+String(start+j).padStart(2,'0')+':00'))
    const temps=slots.map(j=>h.temperature_2m[j])
    const chance=slots.map(j=>h.precipitation_probability[j])
    if(![...temps,...chance].every(Number.isFinite)) throw Error('Incomplete forecast')
    return {day,low:Math.round(Math.min(...temps)),high:Math.round(Math.max(...temps)),wet:Math.max(...chance)}
  })
}
export function clothes(days:ReturnType<typeof outlook>,spares:number) {
  const cold=!days.length||days.some(d=>d.low<=42)
  const wet=!days.length||days.some(d=>d.wet>=40)
  const pairs=4+spares
  return [
    {name:'Train',match:/hoodie|train outfit/i,item:'Train outfit · tee, comfy pants, hoodie',
      tip:'Three hours on the train. Wear a tee under a removable hoodie. Keep one light long sleeve handy if the car is cool.'},
    {name:'Walking',match:/shoes|rain jacket|gloves|coat|warm layers/i,item:cold?'Winter coat':'Light jacket',
      tip:'Wear broken-in walking shoes. '+(wet?'Choose waterproof shoes and keep rain shells and dry socks handy. ':'')+(cold?'Bring a winter coat, hat and gloves.':'Bring a light jacket for evenings.')},
    {name:'Basics',match:/underwear|socks/i,item:'Socks & underwear · pack '+(pairs-1)+' pairs each + wear 1',
      tip:'Four days + '+spares+' spare = '+pairs+' pairs each of socks and underwear. Wear one pair of each on departure.'},
    {name:'Suitcase',match:/pajamas|suitcase|clothes for/i,item:'Suitcase · 3 tees, 2 pants, '+(cold?2:1)+' long sleeves, 2 pajama sets',
      tip:'Three nights. Rewear pants and pajamas. '+(cold?'Use one long sleeve for the train and another for cold walks.':'Keep the long sleeve in the day bag.')}
  ]
}
