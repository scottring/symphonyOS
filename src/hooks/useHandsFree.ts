// Hands-free talking (Scott, 2027-01-01: "like voice mode", with the answer as
// text): one tap opens the microphone and it stays open. A pause sends what was
// said; words said while Symphony is thinking wait for the next turn. Uses the
// browser's own speech recognition, as dictation does (useTranscription).

import { useCallback, useEffect, useRef, useState } from 'react'

/** Long enough to stop and think mid-sentence. */
export const PAUSE_MS = 2200
/** Some browsers leave words "interim" for good; take them after this long unchanged. */
export const STUCK_MS = 3500
/** Nothing heard for this long: close the microphone rather than listen all day. */
export const IDLE_MS = 180_000

/** Said alone, these end listening and go nowhere. */
export const isStop = (words: string) => /^\s*(?:ok(?:ay)?,?\s+)?(?:stop listening|stop talking|that'?s all(?: for now)?|we'?re done)[.!]*\s*$/i.test(words)

/** The iPhone app does the listening itself and hands the page the same kind of
 *  recognizer (KidsDaySpeech.swift). Its words never turn "final", and they can
 *  be taken without closing the microphone, so an ordinary pause is enough. */
export const inPhoneApp = () => typeof window !== 'undefined' && (window.SpeechRecognition as { symphonyApp?: boolean } | undefined)?.symphonyApp === true

type Recognizer = InstanceType<NonNullable<Window['SpeechRecognition']>>
export type HandsFreeProblem = 'blocked' | 'failed' | 'idle' | null

export function useHandsFree(onSay: (words: string) => void) {
  const [listening, setListening] = useState(false)
  const [live, setLive] = useState('')
  const [problem, setProblem] = useState<HandsFreeProblem>(null)
  const say = useRef(onSay)
  useEffect(() => { say.current = onSay })
  const rec = useRef<Recognizer | null>(null)
  const done = useRef(''), part = useRef('')
  const pause = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), idle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const lock = useRef<WakeLockSentinel | null>(null)
  const supported = typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition)

  const stop = useCallback((why: HandsFreeProblem = null) => {
    const r = rec.current
    rec.current = null
    clearTimeout(pause.current); clearTimeout(idle.current)
    if (r) { r.onresult = null; r.onend = null; r.onerror = null; r.abort() }
    void lock.current?.release().catch(() => {}); lock.current = null
    // Words already heard are sent, not lost.
    const words = `${done.current} ${part.current}`.trim()
    done.current = ''; part.current = ''
    setListening(false); setLive(''); setProblem(why)
    if (words && !isStop(words)) say.current(words)
  }, [])

  const start = useCallback(() => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition || rec.current) return
    const r = new Recognition()
    r.continuous = true; r.interimResults = true; r.lang = 'en-US'
    const quiet = () => { clearTimeout(idle.current); idle.current = setTimeout(() => stop('idle'), IDLE_MS) }
    const send = () => {
      const words = `${done.current} ${part.current}`.trim(), stuck = !!part.current
      done.current = ''; part.current = ''; setLive('')
      if (isStop(words)) { stop(); return }
      if (stuck) r.abort() // Drops the words just taken; onend opens it again.
      if (words) say.current(words)
    }
    r.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const words = e.results[i][0].transcript.trim()
        if (e.results[i].isFinal) done.current = `${done.current} ${words}`.trim()
        else interim = `${interim} ${words}`.trim()
      }
      part.current = interim
      setLive(`${done.current} ${interim}`.trim())
      clearTimeout(pause.current)
      pause.current = setTimeout(send, interim && !inPhoneApp() ? STUCK_MS : PAUSE_MS)
      quiet()
    }
    let fails = 0
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') stop('blocked')
      else if (e.error === 'audio-capture' || ++fails >= 3) stop('failed')
    }
    // Browsers close it after a silence; it is still the parent's turn.
    r.onend = () => { if (rec.current === r) setTimeout(() => { if (rec.current === r) try { r.start() } catch { stop('failed') } }, 150) }
    rec.current = r
    setProblem(null)
    try { r.start() } catch { stop('failed'); return }
    setListening(true); quiet()
    // Keep the phone awake while talking.
    void navigator.wakeLock?.request('screen').then((l) => { if (rec.current === r) lock.current = l; else void l.release() }).catch(() => {})
  }, [stop])

  useEffect(() => {
    const away = () => { if (document.visibilityState === 'hidden' && rec.current) stop() }
    document.addEventListener('visibilitychange', away)
    return () => {
      document.removeEventListener('visibilitychange', away)
      done.current = ''; part.current = ''
      if (rec.current) stop()
    }
  }, [stop])

  return { supported, listening, live, problem, start, stop }
}
