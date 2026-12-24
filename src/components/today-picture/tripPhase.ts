export const stages = ['Departure', 'On the train', 'New York', 'Return']
export function phase(now: number) {
  if (now < Date.parse('2026-12-24T16:08:00-05:00')) return 0
  if (now < Date.parse('2026-12-24T18:58:00-05:00')) return 1
  if (now < Date.parse('2026-12-27T00:00:00-05:00')) return 2
  return 3
}
export const eastern = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', {
    timeZone: 'America/New_York',
    hour: 'numeric',
    minute: '2-digit',
  })
type Train = {
  trainNum: string
  updatedAt: string
  stations: {
    code: string
    schDep: string
    dep: string
    arr: string
    status: string
  }[]
}
export function trainReport(
  data: Record<string, Train[]>,
  back: boolean,
  now: number,
) {
  const [number, from, to, date] = back
    ? ['87', 'NYP', 'BAL', '2026-12-27']
    : ['176', 'BAL', 'NYP', '2026-12-24']
  if (!data[number]?.length) return 'No live listing yet for train '+number+'. Times shown are scheduled. Check Amtrak.'
  for (const train of data[number] ?? []) {
    const age = now - Date.parse(train.updatedAt)
    if (train.trainNum !== number || !(age >= 0 && age < 900000)) continue
    const origin = train.stations.find((s) =>
      s.code === from && s.schDep.startsWith(date)
    )
    const end = train.stations.find((s) => s.code === to)
    if (
      !origin || !end || !Number.isFinite(Date.parse(origin.dep)) ||
      !Number.isFinite(Date.parse(end.arr))
    ) continue
    return 'Amtraker · ' + eastern(train.updatedAt) + ' · ' +
      (origin.status === 'Departed' ? 'Departed ' : 'Expected departure ') +
      eastern(origin.dep) +
      (end.status === 'Departed' ? ' · Arrived ' : ' · Expected arrival ') +
      eastern(end.arr)
  }
  return 'No recent report for this train. Check Amtrak.'
}

// Only pass an address line to mapping services. The note can also hold booking codes.
export function hotelAddress(note:string) {
  return note.split(/\r?\n/).map(s=>s.trim()).find(s=>
    /^\d+ .+, New York, NY 1\d{4}$/i.test(s) && !/reservation|confirmation|pin\b|booking|#/i.test(s))
}

export function stationSuggestion(day:number,title:string,details:string) {
  return (day===24||day===27) && /^(Leave for the station|Be at Baltimore Penn|Be at Moynihan)$/i.test(title.trim()) &&
    /^(Ride still open|Suggested buffer)/i.test(details.trim())
}
