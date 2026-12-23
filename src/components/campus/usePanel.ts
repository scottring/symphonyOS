import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'

// Keep the map mounted. Back retraces task → building → search/map, and a
// direct link closes in place without sending someone off the site.
export function usePanel(key: 'place' | 'task') {
  const [params, setParams] = useSearchParams()
  const { state } = useLocation()
  const navigate = useNavigate()
  function open(value: string) {
    const next = new URLSearchParams(params)
    next.set(key, value)
    if (key === 'place') next.delete('task')
    setParams(next, { state: { campusPanel: key }, preventScrollReset: true })
  }
  function close() {
    if (state?.campusPanel === key) {
      navigate(-1)
      return
    }
    const next = new URLSearchParams(params)
    next.delete(key)
    if (key === 'place') next.delete('task')
    setParams(next, { replace: true, preventScrollReset: true })
  }
  return [params.get(key) ?? '', open, close] as const
}
