import { expect, it } from 'vitest'
import { chatHtml } from './chatHtml'

const links = (text: string) => { const d = document.createElement('div'); d.innerHTML = chatHtml(text); return [...d.querySelectorAll('a')].map((a) => [a.getAttribute('href'), a.textContent, a.target, a.rel]) }
it('makes an address a link that opens in a new tab, and leaves the full stop out', () => {
  expect(links('See https://www.example.com/a?b=1&c=2.')).toEqual([['https://www.example.com/a?b=1&c=2', 'example.com/a?b=1&c=2', '_blank', 'noopener noreferrer']])
  expect(links('(https://example.com/x)')[0][0]).toBe('https://example.com/x')
  expect(links('**https://example.com/x**')[0][0]).toBe('https://example.com/x')
})
it('shortens a long one but keeps where it goes', () => {
  const url = `https://example.com/${'a'.repeat(80)}`
  expect(links(url)[0][0]).toBe(url)
  expect(links(url)[0][1]).toMatch(/^example\.com\/a+…$/)
})
it('leaves plain words alone and lets nothing unsafe through', () => {
  expect(links('No address here, not even javascript:alert(1)')).toEqual([])
  const html = chatHtml('https://example.com/"onmouseover="alert(1) <img src=x onerror=alert(1)>')
  const d = document.createElement('div'); d.innerHTML = html
  expect([...d.querySelectorAll('*')].flatMap((e) => e.getAttributeNames()).filter((n) => n.startsWith('on'))).toEqual([])
})
