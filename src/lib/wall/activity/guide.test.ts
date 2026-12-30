import { describe, expect, it } from 'vitest'
import { boardAnswer, lookup, parseGuide } from './guide'
import { guideChannel, guideCode, receiveGuide } from './transferGuide'
const example = [{zone:'Example', bank:'Demo',slot:'Column 2',items:'Test entries',aliases:'placeholders',status:'Agreed' as const}]
describe('Kitchen questions',()=>{
  it('accepts approved fields only and leaves unmatched questions unanswered',()=>{
    expect(parseGuide(example)).toEqual(example)
    expect(parseGuide([{...example[0],private:'no'}])).toBeNull()
    expect(parseGuide([{...example[0],status:'verified!'}])).toBeNull()
    for(const q of ['Where do my test entries go?', 'second column', 'placeholder', 'entry']) expect(lookup(example,q)).toEqual(example)
    expect(lookup(example,'missing')).toEqual([])
    const board={dinner:'Bean soup',next:'Meet at the park',now:'Read'}
    expect(boardAnswer('What’s for dinner?',board)).toBe('Bean soup')
    expect(boardAnswer('dinner example',board)).toBe('')
    expect(boardAnswer('What’s next?',board)).toBe(board.next)
  })
  it('only opens a map sealed for this transfer',async()=>{
    const code=guideCode()
    expect(code).toHaveLength(20)
    expect(await guideChannel(code)).toMatch(/^guide-[a-f0-9]{64}$/)
    const enc = (s:string)=>new TextEncoder().encode(s)
    const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc('guide-body:'+code)), 'AES-GCM',false,['encrypt'])
    const iv=crypto.getRandomValues(new Uint8Array(12))
    const box=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc(JSON.stringify(example))))
    const packet={iv:btoa(String.fromCharCode(...iv)),box:btoa(String.fromCharCode(...box))}
    expect(await receiveGuide(code,packet)).toEqual(example)
    await expect(receiveGuide(guideCode(),packet)).rejects.toThrow()
  })
})
