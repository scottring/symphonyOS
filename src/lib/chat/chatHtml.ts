import DOMPurify from 'dompurify'
import { inlineMarkdownToHtml } from '@/lib/notes/notesToHtml'

const MAX_LABEL = 44

/** A bare web address as a link, named by where it really goes. */
function link(url: string): string {
  const shown = url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
  // An entity (&amp;) cut in half would show as rubbish, so cut before it.
  const label = shown.length > MAX_LABEL ? `${shown.slice(0, MAX_LABEL).replace(/&[a-z#0-9]*$/i, '')}…` : shown
  return `<a href="${url}">${label}</a>`
}

/** What the assistant wrote, as safe HTML: its markdown, and web addresses that open in a new tab. */
export function chatHtml(text: string): string {
  let inLink = false
  const html = inlineMarkdownToHtml(text).split(/(<[^>]+>)/).map((part) => {
    if (part.startsWith('<')) { if (/^<a[\s>]/i.test(part)) inLink = true; else if (/^<\/a/i.test(part)) inLink = false; return part }
    return inLink ? part : part.replace(/https?:\/\/[^\s<>"']+/g, (found) => {
      let url = found.replace(/(&quot;|&#39;|&gt;|[.,;:!?*_])+$/, '')
      if (url.endsWith(')') && !url.includes('(')) url = url.replace(/\)+$/, '').replace(/[.,;:!?]+$/, '')
      return link(url) + found.slice(url.length)
    })
  }).join('')
  const safe = DOMPurify.sanitize(html, { FORBID_ATTR: ['target'] })
  return safe.replace(/<a /g, '<a class="chat-link" target="_blank" rel="noopener noreferrer" ')
}
