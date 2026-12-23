import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { NoteModal } from './NoteModal'

vi.mock('./TiptapEditor', () => ({
  TiptapEditor: ({content, onChange}: {content: string; onChange: (v: string) => void}) =>
    <textarea value={content} onChange={e => onChange(e.target.value)} />,
}))
vi.mock('./TopicPicker', () => ({ TopicPicker: () => null }))
vi.mock('./EntityLinkPicker', () => ({ EntityLinkPicker: () => null }))

function setup(onUpdate: () => Promise<boolean>) {
  const close = vi.fn()
  render(<NoteModal isOpen note={{ id: 'n', type: 'general', source: 'manual', content: 'Entry', createdAt: new Date(), updatedAt: new Date() }}
    topics={[]} onClose={close} onUpdate={onUpdate} onDelete={vi.fn()} />)
  expect(screen.getByRole('button', { name: 'Saved' })).toBeDisabled()
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'First edit' } })
  return close
}

it('keeps a failed edit open for retry, including when closed with Escape', async () => {
  const update = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  const close = setup(update)
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Latest draft' } })
  fireEvent.keyDown(document, {key: 'Escape'})
  fireEvent.click(await screen.findByRole('button', { name: 'Retry save' }))
  expect(update).toHaveBeenNthCalledWith(1, 'n', {content: 'Latest draft'})
  expect(close).not.toHaveBeenCalled()
  expect(await screen.findByRole('button', {name: 'Saved'})).toBeDisabled()
})

it('does not mark new typing as saved while the previous write is in flight', async () => {
  let finish!: (ok: boolean) => void
  const close = setup(() => new Promise<boolean>(resolve => { finish = resolve }))
  fireEvent.click(screen.getByRole('button', {name: 'Close'}))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Another edit' } })
  finish(true)
  expect(await screen.findByRole('button', {name: 'Save'})).toBeEnabled()
  expect(close).not.toHaveBeenCalled()
  expect(screen.getByRole('textbox')).toHaveValue('Another edit')
})
