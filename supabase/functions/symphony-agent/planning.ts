/** Match the household's dated week instead of assuming an ISO Monday. */
export function planningWeekStart(date:string,startsOn:number):string {
 if(![0,1,6].includes(startsOn))throw new Error('Invalid household week start')
 const day=new Date(`${date}T12:00:00Z`)
 day.setUTCDate(day.getUTCDate()-(day.getUTCDay()-startsOn+7)%7)
 return day.toISOString().slice(0,10)
}
