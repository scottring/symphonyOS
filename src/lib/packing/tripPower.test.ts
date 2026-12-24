import {it,expect} from 'vitest'
import {tripPower} from './tripPower'
import {readRow} from './rows'
const board=(...items:string[])=>tripPower(items.map((text,i)=>readRow({id:String(i),text,note:null,completed:i===0},['A','B'])))
it('distinguishes the device from the lead and the charger',()=>{
 const p=board('A — Alexa tablet','A — Alexa tablet charging cable + plug','B — Alexa tablet','Rain jackets')
 expect(p.gear).toHaveLength(3)
 expect(p.kits).toHaveLength(2)
 expect(p.kits[0].check).toBe('Check connector')
 expect(p.kits[1].check).toBe('Match a cable')
 expect(p.summary.packedRows).toBe(1)
 expect(p.kits.some(k=>k.status==='ready')).toBe(false)
})
it('counts a shared hub once and never assumes all ports are compatible',()=>{
 const p=board('A — AirPods Pro + case + USB-C cable','B — Watch + USB-A magnetic puck','A — 7-port GaN hub + power cord')
 expect(p.summary).toMatchObject({listedHubPorts:7,possibleHubDemand:2})
 expect(p.kits.every(k=>k.status==='check')).toBe(true)
})
it('counts a laptop using a hub as demand, not another hub',()=>{
 const p=board('A — MacBook Air + charging cable for hub','B — 7-port GaN hub + power cord')
 expect(p.summary).toMatchObject({listedHubPorts:7,possibleHubDemand:1})
 expect(p.hubs).toHaveLength(1)
})
