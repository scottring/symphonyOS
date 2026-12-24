import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { AskHermes } from '@/lib/packing/hermes'
import type { StoredRow } from '@/lib/packing/rows'

const store = vi.hoisted(() => ({ loadPackingRows: vi.fn(), savePackingChange: vi.fn(), sendPackingRows: vi.fn() }))
vi.mock('@/lib/packing/store', () => store)
import { PackingBoard } from './Packing'

const members = ['Alex', 'Sam'].map((name) => ({ id: name, name }))
const shared = (): StoredRow[] => [
  { id: '1', text: 'Alex — Tablet', note: 'Packing · Alex', completed: false, sort_order: 0 },
  { id: '2', text: 'Sam — Tablet', note: 'Packing · Sam', completed: false, sort_order: 1 },
  { id: '3', text: 'Rain jackets', note: null, completed: false, sort_order: 2 },
]
const say = (words: string) => {
  fireEvent.change(screen.getByLabelText('Packing conversation'), { target: { value: words } })
  fireEvent.click(screen.getByText('Send'))
}
const box = () => screen.getByLabelText('Packing conversation') as HTMLInputElement
async function board(askHermes?: AskHermes) {
  render(<PackingBoard members={members} title="Lake packing" listId="list" userId="me" askHermes={askHermes} />)
  await screen.findByLabelText('Rain jackets')
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  store.loadPackingRows.mockImplementation(async () => shared())
  store.savePackingChange.mockResolvedValue('saved')
})

it('starts without any household’s own names or gear', () => {
  const { container } = render(<PackingBoard members={[]} title="Trip" />)
  expect(container.textContent).not.toMatch(/Ella|Kaleb|Scott|Iris|Alexa|Fire|MacBook|Mekiojeo/)
})

it('adds, ticks, removes and brings back an item', async () => {
  await board()
  say('Add socks for Sam')
  fireEvent.click(await screen.findByLabelText('socks'))
  await waitFor(() => expect(screen.getByLabelText('socks')).toBeChecked())
  fireEvent.click(screen.getByLabelText('Remove socks'))
  await waitFor(() => expect(screen.queryByLabelText('socks')).toBeNull())
  fireEvent.click(await screen.findByText('Undo'))
  expect(await screen.findByLabelText('socks')).toBeChecked()
  expect(screen.getByLabelText('Who packs socks')).toHaveValue('Sam')
})

it('holds the tablet conversation without saving a word of it', async () => {
  const askHermes = vi.fn<AskHermes>()
    .mockResolvedValueOnce({ reply: 'Each tablet needs its cable.', changes: [] })
    .mockResolvedValueOnce({ reply: 'Whose is staying?', changes: [] })
    .mockResolvedValueOnce({ reply: 'Both are coming. One cable is left.', changes: [] })
  await board(askHermes)
  for (const [words, answer] of [
    ['What charging gear do we need for the kids?', 'Each tablet needs its cable.'],
    ['One tablet is staying home', 'Whose is staying?'],
    ['Actually both are coming, and we packed one cable.', 'Both are coming. One cable is left.'],
  ]) { say(words); await screen.findByText(answer) }
  expect(store.savePackingChange).not.toHaveBeenCalled()
  expect(askHermes.mock.calls[2][1].history.join(' ')).toContain('One tablet is staying home')
})

it('saves what Hermes proposes only once accepted', async () => {
  await board(async () => ({ reply: 'Shall I tick Sam’s?', changes: [{ action: 'check', ref: 2 }] }))
  say('is the second tablet done?')
  const go = await screen.findByText('Make this change')
  expect(store.savePackingChange).not.toHaveBeenCalled()
  fireEvent.click(go)
  await waitFor(() => expect(screen.getAllByRole('checkbox')[1]).toBeChecked())
  expect(store.savePackingChange).toHaveBeenCalledTimes(1)
})

it('keeps the words when Hermes is offline, and when saving fails', async () => {
  await board(async () => { throw new Error('offline') })
  say('One tablet is staying home')
  await screen.findByText(/Hermes isn’t answering/)
  expect(box().value).toBe('One tablet is staying home')
  store.savePackingChange.mockResolvedValue('failed')
  say('Add socks')
  await screen.findByText(/Could not save/)
  expect(box().value).toBe('Add socks')
  expect(screen.queryByLabelText('socks')).toBeNull()
})

it('says so without Hermes, rather than saving a sentence', async () => {
  await board()
  say('One tablet is staying home')
  await screen.findByText(/I didn’t save that/)
  expect(store.savePackingChange).not.toHaveBeenCalled()
})

it('yields to a change made elsewhere and shows the latest', async () => {
  await board()
  store.savePackingChange.mockResolvedValue('moved')
  store.loadPackingRows.mockResolvedValue([{ id: '3', text: 'Sam — Rain jackets', note: null, completed: true, sort_order: 2 }])
  fireEvent.click(screen.getByLabelText('Rain jackets'))
  await screen.findByText(/Someone else just changed that item/)
  await waitFor(() => expect(screen.getByLabelText('Who packs Rain jackets')).toHaveValue('Sam'))
  expect(screen.getByLabelText('Rain jackets')).toBeChecked()
})

it('reports a part-saved set and offers only what is left', async () => {
  await board()
  store.savePackingChange.mockResolvedValueOnce('saved').mockResolvedValueOnce('failed')
  say('remove tablet')
  fireEvent.click(await screen.findByText('Remove for everyone'))
  await screen.findByText(/Saved 1 of 2/)
  expect(screen.getAllByLabelText('Tablet')).toHaveLength(1)
  expect(screen.getByRole('group', { name: 'Proposed changes' })).toHaveTextContent('Remove Tablet · Sam')
})

it('closes the list when it is no longer shared', async () => {
  await board()
  store.loadPackingRows.mockResolvedValue(null)
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  await screen.findByText(/no longer shared with you/)
  expect(screen.queryByLabelText('Rain jackets')).toBeNull()
})

it.each(['Just one cable','Only one cable per tablet','Packed the MacBook','Packed rain jackets and the MacBook','Packed the tablet'])('routes ambiguous speech to Hermes without writing: %s',async words=>{
  store.loadPackingRows.mockResolvedValue([...shared(),{id:'4',text:'Alex — MacBook + brick + cable',completed:false,note:null}])
  const ask=vi.fn<AskHermes>().mockResolvedValue({reply:'Let’s check that.',changes:[]})
  await board(ask)
  say(words)
  await screen.findByText('Let’s check that.')
  expect(ask.mock.calls[0][0]).toBe(words)
  expect(store.savePackingChange).not.toHaveBeenCalled()
})

it('opens the charging canvas from a question without editing the list',async()=>{
 const ask=vi.fn<AskHermes>().mockResolvedValue({reply:'Check the cables.',changes:[]})
 await board(ask)
 say('What chargers do we need?')
 await screen.findByText('Check the cables.')
 expect(screen.queryByLabelText('Rain jackets')).toBeNull()
 expect(ask.mock.calls[0][1].chargingCheck).toMatchObject({listedRows:2})
 fireEvent.click(screen.getByText('← All packing'))
 expect(screen.getByLabelText('Rain jackets')).toBeVisible()
 expect(store.savePackingChange).not.toHaveBeenCalled()
})

it('lets a short follow-up go directly to Hermes without creating a row', async () => {
  const ask = vi.fn<AskHermes>().mockResolvedValue({source:'Hermes',reply:'Use the tablet lead.',changes:[]})
  await board(ask)
  fireEvent.change(box(), {target:{value:'the other one'}})
  fireEvent.click(screen.getByText('Ask Hermes'))
  await screen.findByText('Hermes · Use the tablet lead.')
  expect(store.savePackingChange).not.toHaveBeenCalled()
})

it('keeps the wall overview open during a tablet question and offers inline controls', async()=>{
 const ask=vi.fn<AskHermes>().mockResolvedValue({reply:'Check both tablets.',changes:[]})
 render(<PackingBoard wall members={members} title="Lake packing" listId="list" userId="me" askHermes={ask}/>)
 await screen.findByLabelText('Rain jackets')
 say('Which tablets?')
 await screen.findByText('Check both tablets.')
 expect(screen.getByLabelText('Rain jackets')).toBeInTheDocument()
 fireEvent.click(screen.getByLabelText('Options for Rain jackets'))
 expect(screen.getByLabelText('Who packs Rain jackets')).toBeInTheDocument()
})

it('keeps repacking independent of the outbound family list',async()=>{
 render(<PackingBoard members={members} title="Lake packing" listId="list" userId="me" repackKey="return-sample"/>)
 const check=await screen.findByLabelText('Alex — Tablet')
 fireEvent.click(check)
 expect(localStorage.getItem('return-sample')).toContain('Alex — Tablet')
 expect(store.savePackingChange).not.toHaveBeenCalled()
})

it('adds an item directly to a person without changing the board filter',async()=>{
 render(<PackingBoard wall members={members} title="Lake packing" listId="list" userId="me"/>)
 fireEvent.click(await screen.findByLabelText('Add item to Sam'))
 fireEvent.change(screen.getByLabelText('New item for Sam'),{target:{value:'Scarf'}})
 fireEvent.click(screen.getByText('Add'))
 await screen.findByLabelText('Scarf')
 expect(store.savePackingChange).toHaveBeenCalledWith('list','me',expect.objectContaining({after:expect.objectContaining({text:'Sam — Scarf'})}))
 expect(screen.getByLabelText('Rain jackets')).toBeInTheDocument()
})

it('prints everyone and shared items with current checks even from a filtered board', async () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => {})
  try {
    store.loadPackingRows.mockResolvedValueOnce(shared().map(r => ({ ...r, completed: r.id === '2' })))
    await board()
    fireEvent.click(screen.getByText('Alex · 1'))
    fireEvent.click(screen.getByRole('button', {name:'Print all'}))
    expect(print).toHaveBeenCalledOnce()
    const paper = document.querySelector('.packingPaper')!
    expect(paper.textContent).toContain('AlexTabletSamXTabletSharedRain jackets')
    expect(store.savePackingChange).not.toHaveBeenCalled()
  } finally {
    print.mockRestore()
  }
})
