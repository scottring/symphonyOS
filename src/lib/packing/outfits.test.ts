import {it,expect} from 'vitest'
import {clothes,outlook} from './outfits'
it('counts worn pairs once and supports a second spare',()=>{
 expect(clothes([],1)[2].item).toContain('pack 4 pairs each + wear 1')
 expect(clothes([],2)[2].item).toContain('pack 5 pairs each + wear 1')
})
it('excludes hours outside the visit and handles missing weather',()=>{
 const h={time:Array.from({length:96},(_,i)=>new Date(Date.UTC(2026,11,24,i)).toISOString().slice(0,16)),temperature_2m:Array(96).fill(60),precipitation_probability:Array(96).fill(0)}
 h.precipitation_probability[95]=100
 expect(clothes(outlook(h),1)[1].tip).not.toContain('waterproof')
 h.precipitation_probability[19]=75
 h.temperature_2m[33]=34
 expect(clothes(outlook(h),1)[1].tip).toMatch(/waterproof.*winter coat/)
 h.time.pop()
 h.time.splice(19,1)
 expect(()=>outlook(h)).toThrow()
})
