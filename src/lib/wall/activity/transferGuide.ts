import { parseGuide } from './guide'

// One-use, random 100-bit capability. Only its digest addresses the room.
// The relay sees ciphertext. Never type a password or share the code in a URL.
export function guideCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(20)), x => alphabet[x%32]).join('')
}
const encode = (s: string) => new TextEncoder().encode(s)
export async function guideChannel(code: string) {
  const digest = await crypto.subtle.digest('SHA-256', encode('guide-channel:'+code))
  return 'guide-'+Array.from(new Uint8Array(digest), b=>b.toString(16).padStart(2,'0')).join('')
}
export async function receiveGuide(code: string, packet: {iv: string; box: string}) {
  const bytes = (s: string) => Uint8Array.from(atob(s), c=>c.charCodeAt(0))
  if (!packet || typeof packet.box !== 'string' || packet.box.length > 120000 || typeof packet.iv !== 'string' || packet.iv.length !== 16) return null
  const key = await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',encode('guide-body:'+code)), 'AES-GCM',false,['decrypt'])
  const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(packet.iv)},key,bytes(packet.box))
  return parseGuide(JSON.parse(new TextDecoder().decode(plain)))
}
