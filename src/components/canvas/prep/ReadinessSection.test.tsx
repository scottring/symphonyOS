import {describe,it,expect,vi,beforeEach} from 'vitest'
import {render,screen,fireEvent,within,waitFor} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {ReadinessSection} from './ReadinessSection'
import type {Task} from '@/types/task'
import type {Contact} from '@/types/contact'
const files=vi.hoisted(()=>({list:vi.fn()}))
vi.mock('@/lib/taskAttachments',()=>({listAttachments:files.list}))
const t=(id:string,rest:Partial<Task>={})=>({id,title:id,...rest} as Task)
const cami={id:'cami',name:'Cami',phone:'(413) 555-0142',email:'cami@school.org'} as Contact
function show(task:Task,extra:{allTasks?:Task[];contacts?:Contact[]}={}){
 const handlers={onOpenTask:vi.fn(),onAdd:vi.fn()}
 render(<MemoryRouter><ReadinessSection task={task} allTasks={extra.allTasks??[task]} contacts={extra.contacts??[]} files={[]} {...handlers}/></MemoryRouter>)
 return handlers
}
beforeEach(()=>{vi.clearAllMocks();files.list.mockResolvedValue([])})

describe('Add to this',()=>{
 it('a bare task shows only the add chips, which open the existing editors',()=>{
  const h=show(t('bare'))
  expect(screen.queryByRole('list')).not.toBeInTheDocument()
  const chips=within(screen.getByRole('group',{name:'Add'})).getAllByRole('button').map(b=>b.textContent)
  expect(chips).toEqual(['Phone','Steps','Note','Place','Link','Photo or file','Contact','Email'])
  fireEvent.click(screen.getByRole('button',{name:'Add steps'}))
  expect(h.onAdd).toHaveBeenCalledWith('subtask')
 })
 it('offers only what the task does not carry, and nothing twice',()=>{
  show(t('call',{title:'Call Cami',contactId:'cami',notes:'Pickup time?'}),{contacts:[cami]})
  const chips=within(screen.getByRole('group',{name:'Add'})).getAllByRole('button').map(b=>b.textContent)
  expect(chips).not.toContain('Contact');expect(chips).not.toContain('Note');expect(chips).toContain('Link')
  expect(screen.queryByText(/Pickup time/)).not.toBeInTheDocument()
 })
 it('shows what the plan above carries, read-only, with a way to open it',async()=>{
  files.list.mockImplementation(async(_type:string,id:string)=>id==='month'?[{id:'f1',fileName:'list.pdf',url:'https://files.test/list.pdf',documentLabel:null}]:[])
  const month=t('month',{title:'Classroom ready',links:[{url:'https://supplies.test',title:'Supply list'}]})
  const week=t('week',{title:'Shop for class supplies',sourceId:'month'})
  const h=show(week,{allTasks:[week,month]})
  const from=screen.getByRole('group',{name:'From Classroom ready'})
  expect(within(from).getByRole('link',{name:'Open Supply list'})).toHaveAttribute('href','https://supplies.test')
  await waitFor(()=>expect(within(from).getByRole('link',{name:'Open list.pdf'})).toBeInTheDocument())
  fireEvent.click(within(from).getByRole('button',{name:'Classroom ready'}))
  expect(h.onOpenTask).toHaveBeenCalledWith('month')
  expect(week.links).toBeUndefined()
 })
})
