import { useEffect, useState } from 'react'
import { CloudRain } from 'lucide-react'
import { weatherCondition } from '@/lib/weatherIcon'
import type { Trip } from './nycTrip'

interface Reading { temp: number; rain: number; words: string; alerts: string[] | null; at: Date }

async function read({ date, hour, lat, lng }: Trip['arrival'], signal: AbortSignal): Promise<Reading> {
  const get = async (url: string) => {
    const response = await fetch(url, { signal })
    if (!response.ok) throw new Error(String(response.status))
    return response.json()
  }
  const [forecast, warnings] = await Promise.all([
    get(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&hourly=temperature_2m,precipitation_probability,weather_code&temperature_unit=fahrenheit&timezone=America%2FNew_York&start_date=${date}&end_date=${date}`),
    get(`https://api.weather.gov/alerts/active?point=${lat},${lng}`).catch(() => null),
  ])
  const i = forecast.hourly.time.indexOf(`${date}T${String(hour).padStart(2, '0')}:00`)
  if (i < 0) throw new Error('no reading for that hour')
  const until = (iso: string) => new Date(iso).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', timeZone: 'America/New_York' })
  return {
    temp: Math.round(forecast.hourly.temperature_2m[i]),
    rain: forecast.hourly.precipitation_probability[i],
    words: weatherCondition(forecast.hourly.weather_code[i]),
    // Null means the warnings could not be checked, which is not "none".
    alerts: warnings && warnings.features
      .map((f: { properties: { event: string; ends: string | null; expires: string } }) => f.properties)
      .filter((p: { ends: string | null; expires: string }) => new Date(p.ends ?? p.expires) > new Date())
      .map((p: { event: string; ends: string | null; expires: string }) => `${p.event} until ${until(p.ends ?? p.expires)}`),
    at: new Date(),
  }
}

export function ArrivalWeather({ arrival }: { arrival: Trip['arrival'] }) {
  const [reading, setReading] = useState<Reading | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const stop = new AbortController()
    const look = () => void read(arrival, stop.signal)
      .then((r) => { setReading(r); setFailed(false) })
      .catch(() => { if (!stop.signal.aborted) setFailed(true) })
    look()
    const timer = setInterval(look, 30 * 60 * 1000)
    return () => { stop.abort(); clearInterval(timer) }
  }, [arrival])

  return <article>
    <small><CloudRain /> {arrival.place.toUpperCase()} · {arrival.hour % 12 || 12} PM · {arrival.date.slice(5)}</small>
    <h3>{reading ? `${reading.temp}° · ${reading.words}` : failed ? 'Forecast unavailable' : 'Checking the forecast…'}</h3>
    {reading && <p>
      {reading.rain}% chance of precipitation.{' '}
      {reading.alerts === null ? 'Weather warnings could not be checked.' : reading.alerts.length ? reading.alerts.join('. ') + '.' : 'No weather warnings now.'}
      <br />Open-Meteo and National Weather Service, checked {reading.at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}{failed ? '. The latest check failed.' : ''}
    </p>}
    <a href={`https://forecast.weather.gov/MapClick.php?lat=${arrival.lat}&lon=${arrival.lng}`} target="_blank" rel="noreferrer">Full forecast ↗</a>
  </article>
}
