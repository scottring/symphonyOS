import { chargingCoverage, type ChargingKit, type Lead, type Source } from './coverage'
import type { PackingRow } from './rows'

export const powerTopic = /\b(charg\w*|power|plug\w*|cables?|electronics|devices?|usb|tablets?|laptops?|macbooks?|airpods?|phones?|watches|watch|hub)\b/i
const accessory = /\b(chargers?|charging|cables?|leads?|pucks?|bricks?|plugs?|adapter|hub|cord|magsafe)\b/i
const device = /\b(tablet|ipad|kindle|phone|iphone|laptop|macbook|airpods|headphones|watch)\b/i
const hub = /\b(hub|charging station|multiport charger)\b/i
const watts = (s:string) => Number(s.match(/(\d+)\s*w\b/i)?.[1]) || null
const plug = (s:string) => s.match(/usb[- ]?[ca]|micro[- ]?usb|lightning|magsafe/i)?.[0].toUpperCase().replace(/[ -]/g,'') ?? null
const packed = (r:PackingRow) => r.completed ? 'packed' as const : 'planned' as const

/** One current checklist line represents one kit unless quantities are confirmed.
 * Keep assigned kits separate. Never count a historical item as packed or infer
 * an accessory's connector from a different device. */
export function tripPower(rows:PackingRow[]) {
  const gear = rows.filter(r=>!/\b(?:tablet prep|test in airplane mode|download movies)\b/i.test(r.item) && (powerTopic.test(r.item)||device.test(r.item)||accessory.test(r.item)))
  const hubs = gear.filter(r=>hub.test(r.item) && !device.test(r.item) && !/for (the )?hub/i.test(r.item))
  const devices = gear.filter(r=>!hubs.includes(r) && device.test(r.item) &&
    (!accessory.test(r.item) || /\+|\bwith\b|\band\b/i.test(r.item) && !/charging cable|charger for|cable for/i.test(r.item.split('+')[0])))
  const loose = gear.filter(r=>!devices.includes(r)&&!hubs.includes(r))
  const claimed = new Set<string>()
  const kits = devices.map(r=>{
    const kind = r.item.match(device)![0]
    const bundled = accessory.test(r.item)
    const matches = loose.filter(a=>a.who===r.who && !claimed.has(a.id) &&
      a.item.toLowerCase().includes(kind.toLowerCase()) && accessory.test(a.item))
    const cable = bundled ? r : matches.length===1 ? matches[0] : undefined
    if(cable)claimed.add(cable.id)
    const text = cable?.item ?? ''
    const own = /\b(brick|plug|wall charger|power supply)\b/i.test(text)
    const source = own ? cable : hubs.length===1 ? hubs[0] : undefined
    const end = /usb[- ]?c to magsafe/i.test(text) ? 'MAGSAFE' : plug(text)
    const lead: Lead | undefined = cable && {
      id:cable.id+'-lead',name:text,carrier:cable.who,where:packed(cable),
      from:plug(text),to:/puck/i.test(text)?null:end,maxWatts:null,
    }
    const supply: Source | undefined = source && {
      id:source.id+'-source',name:source.item,carrier:source.who,where:packed(source),
      wall:null,totalWatts:watts(source.item),ports:[{plug:null,watts:null}],
    }
    // Assess one possible path per device without expanding an unverified hub
    // into identical, fully rated ports. Check total demand separately below.
    const kit:ChargingKit={outlet:null,adapters:[],devices:[{id:r.id,name:r.item,who:r.who,
      travels:true,input:plug(r.item.split('+')[0]),watts:null}],leads:lead?[lead]:[],sources:supply?[supply]:[]}
    const result = chargingCoverage(kit).devices[0]
    const check = !cable ? 'Match a cable' : /if wireless/i.test(text) ? 'Wired or wireless?' :
      !end ? 'Check connector' : !source ? 'Check power source' :
      result.status==='short' ? 'Check fit' : 'Verify plug and power'
    return {row:r,cable,source,own,check,status:result.status}
  })
  const shared = kits.filter(k=>!k.own && k.cable && !/if wireless/i.test(k.cable.item))
  const ports = hubs.length===1 ? Number(hubs[0].item.match(/(\d+)[ -]port/i)?.[1])||null : null
  const summary = {
    listedRows:gear.length,packedRows:gear.filter(r=>r.completed).length,
    kitChecks:kits.map(k=>({who:k.row.who,device:k.row.item,check:k.check,status:k.status})),
    possibleHubDemand:shared.length,listedHubPorts:ports,
    caveat:'Counts are checklist rows. Hub demand excludes conditional headphones and assumes one port per listed kit without its own plug. Hub port types, power limits and device compatibility are unverified. A bundled row does not establish partial progress. Current trip devices override old gear.'
  }
  return {gear,kits,hubs,summary}
}
