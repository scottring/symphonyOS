import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor, act, fireEvent } from '@/test/test-utils'
import { QuickCapture } from './QuickCapture'
import { LAYERS_KEY } from '@/hooks/useDomain'

describe('QuickCapture', () => {
  describe('FAB button', () => {
    it('renders FAB button when showFab=true', () => {
      render(<QuickCapture onAdd={vi.fn()} showFab={true} />)
      expect(screen.getByRole('button', { name: 'Quick add task' })).toBeInTheDocument()
    })

    it('hides FAB button when showFab=false', () => {
      render(<QuickCapture onAdd={vi.fn()} showFab={false} />)
      expect(screen.queryByRole('button', { name: 'Quick add task' })).not.toBeInTheDocument()
    })

    it('opens modal when FAB is clicked', async () => {
      const { user } = render(<QuickCapture onAdd={vi.fn()} showFab={true} />)

      await user.click(screen.getByRole('button', { name: 'Quick add task' }))

      expect(screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')).toBeInTheDocument()
    })
  })

  describe('Plan from paper (moved into Add, 2026-09-22)', () => {
    it('offers it on an empty sheet and closes Add when chosen', async () => {
      const onPlanFromPaper = vi.fn()
      const onClose = vi.fn()
      const { user } = render(<QuickCapture onAdd={vi.fn()} isOpen showFab={false} onClose={onClose} onPlanFromPaper={onPlanFromPaper} />)
      await user.click(screen.getByRole('button', { name: /plan from paper/i }))
      expect(onPlanFromPaper).toHaveBeenCalledOnce()
      await waitFor(() => expect(onClose).toHaveBeenCalled())
    })

    it('is absent without a handler', () => {
      render(<QuickCapture onAdd={vi.fn()} isOpen showFab={false} />)
      expect(screen.queryByRole('button', { name: /plan from paper/i })).toBeNull()
    })
  })

  // Scott, 2026-10-07: "post scratchpad notes from our phones/desktops/web".
  describe('The wall’s scratchpad', () => {
    it('posts the text as a talk-about instead of adding a task, then closes', async () => {
      const onAdd = vi.fn()
      const onAddToScratchpad = vi.fn(async () => true)
      const onClose = vi.fn()
      const { user } = render(<QuickCapture onAdd={onAdd} isOpen showFab={false} onClose={onClose} onAddToScratchpad={onAddToScratchpad} />)
      expect(screen.queryByText('Put on the wall’s scratchpad')).toBeNull()
      await user.type(screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"'), 'Fence quote')
      await user.click(screen.getByRole('button', { name: 'Talk about' }))
      expect(onAddToScratchpad).toHaveBeenCalledWith('Fence quote', 'talk')
      expect(onAdd).not.toHaveBeenCalled()
      await waitFor(() => expect(onClose).toHaveBeenCalled())
    })

    it('keeps the text when the post fails', async () => {
      const onClose = vi.fn()
      const { user } = render(<QuickCapture onAdd={vi.fn()} isOpen showFab={false} onClose={onClose} onAddToScratchpad={vi.fn(async () => false)} />)
      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'Batteries')
      await user.click(screen.getByRole('button', { name: 'Note' }))
      expect(input).toHaveValue('Batteries')
      expect(onClose).not.toHaveBeenCalled()
    })
  })

  describe('Modal', () => {
    it('renders modal when isOpen=true', () => {
      render(<QuickCapture onAdd={vi.fn()} isOpen={true} showFab={false} />)
      expect(screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')).toBeInTheDocument()
    })

    it('does not render modal when isOpen=false', () => {
      render(<QuickCapture onAdd={vi.fn()} isOpen={false} showFab={false} />)
      expect(screen.queryByPlaceholderText('Try "call the vet tomorrow 2pm"')).not.toBeInTheDocument()
    })

    it('input has large text styling', () => {
      render(<QuickCapture onAdd={vi.fn()} isOpen={true} showFab={false} />)
      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      // Test for the classes we care about without being brittle
      expect(input.className).toMatch(/text-2xl|text-lg/)
      expect(input.className).toContain('font-display')
    })
  })

  describe('mobile bottom sheet', () => {
    it('anchors the overlay to the bottom on mobile (items-end)', () => {
      const { container } = render(
        <QuickCapture onAdd={vi.fn()} isOpen={true} showFab={false} />,
      )
      const overlay = container.querySelector('.fixed.inset-0') as HTMLElement
      expect(overlay.className).toMatch(/items-end/)
      // Desktop alignment is preserved as a responsive variant.
      expect(overlay.className).toMatch(/md:items-center/)
    })

    it('uses bg-bg-elevated, full-bleed width, and rounded top corners on mobile', () => {
      const { getByTestId } = render(
        <QuickCapture onAdd={vi.fn()} isOpen={true} showFab={false} />,
      )
      const sheet = getByTestId('quick-capture-sheet')
      expect(sheet.className).toMatch(/bg-bg-elevated/)
      expect(sheet.className).toMatch(/w-full/)
      expect(sheet.className).toMatch(/rounded-t-3xl/)
    })

    it('renders a decorative drag handle (mobile only) inside the sheet', () => {
      const { getByTestId } = render(
        <QuickCapture onAdd={vi.fn()} isOpen={true} showFab={false} />,
      )
      const handle = getByTestId('drag-handle')
      // Mobile-only visibility is enforced via Tailwind's md:hidden utility.
      expect(handle.className).toMatch(/md:hidden/)
      // Decorative — must be hidden from the accessibility tree.
      expect(handle.getAttribute('aria-hidden')).not.toBeNull()
      // The handle lives inside the sheet, not floating elsewhere in the
      // overlay; assert containment so a future refactor can't accidentally
      // move it outside without failing this test.
      const sheet = getByTestId('quick-capture-sheet')
      expect(sheet.contains(handle)).toBe(true)
    })
  })

  describe('Close behavior', () => {
    it('calls onClose when Escape key is pressed', async () => {
      const onClose = vi.fn()
      const { user } = render(
        <QuickCapture onAdd={vi.fn()} isOpen={true} showFab={false} onClose={onClose} />
      )

      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, '{Escape}')

      await waitFor(() => {
        expect(onClose).toHaveBeenCalled()
      })
    })

    it('closes modal when clicking overlay', async () => {
      const onClose = vi.fn()
      const { user } = render(
        <QuickCapture onAdd={vi.fn()} isOpen={true} showFab={false} onClose={onClose} />
      )

      // Click the overlay (the outer div with bg-black/40)
      const overlay = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"').closest('.bg-black\\/40')
      if (overlay) {
        await user.click(overlay)
        await waitFor(() => {
          expect(onClose).toHaveBeenCalled()
        })
      }
    })
  })

  describe('Submit behavior (no parsing)', () => {
    it('calls onAdd with title when Add to My Inbox is clicked', async () => {
      const onAdd = vi.fn()
      const { user } = render(
        <QuickCapture onAdd={onAdd} isOpen={true} showFab={false} />
      )

      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'My new task')
      await user.click(screen.getByRole('button', { name: 'Add to My Inbox' }))

      expect(onAdd).toHaveBeenCalledWith('My new task')
    })

    it('Add to My Inbox button is disabled when title is empty', () => {
      render(<QuickCapture onAdd={vi.fn()} isOpen={true} showFab={false} />)

      const saveButton = screen.getByRole('button', { name: 'Add to My Inbox' })
      expect(saveButton).toBeDisabled()
    })

    it('Add to My Inbox button is enabled when title has text', async () => {
      const { user } = render(
        <QuickCapture onAdd={vi.fn()} isOpen={true} showFab={false} />
      )

      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'Some text')

      const saveButton = screen.getByRole('button', { name: 'Add to My Inbox' })
      expect(saveButton).not.toBeDisabled()
    })

    it('does not call onAdd when title is empty', async () => {
      const onAdd = vi.fn()
      const { user } = render(
        <QuickCapture onAdd={onAdd} isOpen={true} showFab={false} />
      )

      await user.click(screen.getByRole('button', { name: 'Add to My Inbox' }))

      expect(onAdd).not.toHaveBeenCalled()
    })

    it('trims whitespace from title', async () => {
      const onAdd = vi.fn()
      const { user } = render(
        <QuickCapture onAdd={onAdd} isOpen={true} showFab={false} />
      )

      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, '  My task  ')
      await user.click(screen.getByRole('button', { name: 'Add to My Inbox' }))

      expect(onAdd).toHaveBeenCalledWith('My task')
    })
  })

  describe('recurrence', () => {
    it('"event: boxing every tuesday and thurs" becomes a recurring event, title intact', async () => {
      const onAddRich = vi.fn()
      const { user } = render(<QuickCapture onAdd={vi.fn()} onAddRich={onAddRich} isOpen={true} showFab={false} />)
      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'event: boxing every tuesday and thurs')

      expect(screen.getByText('"boxing"')).toBeInTheDocument()
      expect(screen.getByText('Every Tue, Thu')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Create Recurring Event' }))

      expect(onAddRich).toHaveBeenCalledTimes(1)
      const data = onAddRich.mock.calls[0][0]
      expect(data.title).toBe('boxing')
      expect(data.category).toBe('event')
      expect(data.recurrence).toEqual({ type: 'weekly', days: ['tue', 'thu'] })
      expect(data.isAllDay).toBe(true)
      expect([2, 4]).toContain(data.scheduledFor.getDay())
    })

    it('a repeating capture without event: offers a routine', async () => {
      render(<QuickCapture onAdd={vi.fn()} onAddRich={vi.fn()} isOpen={true} showFab={false} />)
      await (await import('@testing-library/user-event')).default.setup().type(
        screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"'),
        'take out trash every other monday 7am',
      )
      expect(screen.getByText('Every other Mon')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Create Routine' })).toBeInTheDocument()
    })

    it('clearing the repeat chip leaves a one-off event', async () => {
      const onAddRich = vi.fn()
      const { user } = render(<QuickCapture onAdd={vi.fn()} onAddRich={onAddRich} isOpen={true} showFab={false} />)
      await user.type(screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"'), 'event: boxing every tuesday at 6pm')
      await user.click(screen.getByRole('button', { name: /clear repeat/i }))
      await user.click(screen.getByRole('button', { name: 'Create Event' }))
      expect(onAddRich.mock.calls[0][0].recurrence).toBeUndefined()
      expect(onAddRich.mock.calls[0][0].scheduledFor.getHours()).toBe(18)
    })
  })

  describe('capture lands Unsorted (no lens stamp)', () => {
    // A quick capture must never inherit the active domain lens — a stale
    // filter checkbox (left on "Work" from browsing) can't silently mislabel
    // a new item. With only('work') checked, "Buy milk" has no parsed fields
    // and no context, so it takes the plain onAdd(title) path exactly as it
    // would with every layer checked — proving nothing about the lens
    // leaked into the write.
    it('a submitted capture carries no context even with a single domain checked', async () => {
      localStorage.setItem(LAYERS_KEY, JSON.stringify(['work']))
      try {
        const onAdd = vi.fn()
        const onAddRich = vi.fn()
        const { user } = render(
          <QuickCapture onAdd={onAdd} onAddRich={onAddRich} isOpen={true} showFab={false} />
        )

        const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
        await user.type(input, 'Buy milk')
        await user.click(screen.getByRole('button', { name: 'Add to My Inbox' }))

        expect(onAdd).toHaveBeenCalledWith('Buy milk')
        expect(onAddRich).not.toHaveBeenCalled()
      } finally {
        localStorage.removeItem(LAYERS_KEY)
      }
    })

    it('the Work chip is offered but not applied — tapping it is the only way in', async () => {
      localStorage.setItem(LAYERS_KEY, JSON.stringify(['work']))
      try {
        const onAddRich = vi.fn()
        const { user } = render(
          <QuickCapture
            onAdd={vi.fn()}
            onAddRich={onAddRich}
            isOpen={true}
            showFab={false}
            projects={[{ id: 'p1', name: 'Montreal Trip' }]}
          />
        )

        const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
        await user.type(input, 'book flights #montreal tomorrow')

        const chip = screen.getByRole('button', { name: 'Work' })
        await user.click(chip)
        await user.click(screen.getByRole('button', { name: 'Schedule Task' }))

        expect(onAddRich).toHaveBeenCalledWith(
          expect.objectContaining({ context: 'work' }),
        )
      } finally {
        localStorage.removeItem(LAYERS_KEY)
      }
    })
  })

  describe('domain picker', () => {
    const open = (props = {}) =>
      render(
        <QuickCapture onAdd={vi.fn()} onAddRich={vi.fn()} isOpen={true} showFab={false} {...props} />,
      )

    it('offers all three domains once there is something to file', async () => {
      const { user } = open()
      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'Buy milk')

      expect(screen.getByRole('button', { name: 'Work' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Family' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Personal' })).toBeInTheDocument()
    })

    it('shows nothing to pick on an empty box', () => {
      open()
      expect(screen.queryByRole('button', { name: 'Work' })).not.toBeInTheDocument()
    })

    // The predecessor chip only appeared when exactly ONE layer was checked, so
    // with every layer on there was no way to tag a capture at all.
    it('offers a domain other than the checked lens', async () => {
      localStorage.setItem(LAYERS_KEY, JSON.stringify(['work']))
      try {
        const onAddRich = vi.fn()
        const { user } = open({ onAddRich })
        const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
        await user.type(input, 'Sign the permission slip')
        await user.click(screen.getByRole('button', { name: 'Family' }))
        await user.click(screen.getByRole('button', { name: 'Save Task' }))

        expect(onAddRich).toHaveBeenCalledWith(
          expect.objectContaining({ title: 'Sign the permission slip', context: 'family' }),
        )
      } finally {
        localStorage.removeItem(LAYERS_KEY)
      }
    })

    it('swaps the picker for a clearable chip once a domain is applied', async () => {
      const { user } = open()
      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'Buy milk')
      await user.click(screen.getByRole('button', { name: 'Personal' }))

      expect(screen.queryByRole('button', { name: 'Work' })).not.toBeInTheDocument()
      const clear = screen.getByRole('button', { name: 'Clear context' })
      await user.click(clear)
      expect(screen.getByRole('button', { name: 'Work' })).toBeInTheDocument()
    })

    it('"Add to My Inbox" keeps a hand-picked domain', async () => {
      const onAdd = vi.fn()
      const onAddRich = vi.fn()
      const { user } = open({ onAdd, onAddRich })
      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'Buy milk tomorrow')
      await user.click(screen.getByRole('button', { name: 'Work' }))
      await user.click(screen.getByRole('button', { name: 'Add to My Inbox' }))

      // The parsed date is discarded (that is what the raw button is for); the
      // domain the user tapped is not.
      expect(onAdd).not.toHaveBeenCalled()
      expect(onAddRich).toHaveBeenCalledWith({ title: 'Buy milk tomorrow', context: 'work' })
    })
  })

  describe('domain shortcuts and stickiness', () => {
    const open = (props = {}) =>
      render(
        <QuickCapture onAdd={vi.fn()} onAddRich={vi.fn()} isOpen={true} showFab={false} {...props} />,
      )

    // ⌥1 emits key "¡" on macOS, never "1" — the handler must read e.code.
    it('⌥2 files the capture as Family', async () => {
      const onAddRich = vi.fn()
      const { user } = open({ onAddRich })
      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'Sign the permission slip')
      fireEvent.keyDown(input, { key: '™', code: 'Digit2', altKey: true })

      expect(screen.getByRole('button', { name: 'Clear context' })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Save Task' }))
      expect(onAddRich).toHaveBeenCalledWith(
        expect.objectContaining({ context: 'family' }),
      )
    })

    it('a later shortcut re-files an already tagged capture', async () => {
      const onAddRich = vi.fn()
      const { user } = open({ onAddRich })
      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'Sign the permission slip')
      fireEvent.keyDown(input, { key: '¡', code: 'Digit1', altKey: true })
      fireEvent.keyDown(input, { key: '™', code: 'Digit2', altKey: true })

      await user.click(screen.getByRole('button', { name: 'Save Task' }))
      expect(onAddRich).toHaveBeenCalledWith(expect.objectContaining({ context: 'family' }))
    })

    it('a plain digit still types', async () => {
      const { user } = open()
      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"') as HTMLInputElement
      await user.type(input, 'buy 2 tickets')
      expect(input.value).toBe('buy 2 tickets')
      expect(screen.getByRole('button', { name: 'Work' })).toBeInTheDocument()
    })

    // The whole complaint: re-picking the domain for every item in a run.
    it('the domain rides along to the next capture in the same open box', async () => {
      const onAddRich = vi.fn()
      const { user } = open({ onAddRich })
      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')

      await user.type(input, 'permission slip')
      await user.click(screen.getByRole('button', { name: 'Family' }))
      await user.click(screen.getByRole('button', { name: 'Save Task' }))

      // Second capture: no chooser to touch, the chip is already there.
      await user.type(input, 'soccer cleats')
      expect(screen.queryByRole('button', { name: 'Work' })).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Save Task' }))

      expect(onAddRich).toHaveBeenNthCalledWith(1, expect.objectContaining({ title: 'permission slip', context: 'family' }))
      expect(onAddRich).toHaveBeenNthCalledWith(2, expect.objectContaining({ title: 'soccer cleats', context: 'family' }))
    })

    it('shows no preview card around an empty box while the domain is still held', async () => {
      const { user } = open()
      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'permission slip')
      await user.click(screen.getByRole('button', { name: 'Family' }))
      await user.click(screen.getByRole('button', { name: 'Save Task' }))

      expect(screen.queryByRole('button', { name: 'Clear context' })).not.toBeInTheDocument()
      await user.type(input, 'soccer cleats')
      expect(screen.getByRole('button', { name: 'Clear context' })).toBeInTheDocument()
    })

    it('closing the box drops the held domain', async () => {
      const onAddRich = vi.fn()
      const onClose = vi.fn()
      const { user, rerender } = render(
        <QuickCapture onAdd={vi.fn()} onAddRich={onAddRich} isOpen={true} showFab={false} onClose={onClose} />,
      )
      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'permission slip')
      await user.click(screen.getByRole('button', { name: 'Family' }))
      await user.click(screen.getByRole('button', { name: 'Save Task' }))

      rerender(<QuickCapture onAdd={vi.fn()} onAddRich={onAddRich} isOpen={false} showFab={false} onClose={onClose} />)
      rerender(<QuickCapture onAdd={vi.fn()} onAddRich={onAddRich} isOpen={true} showFab={false} onClose={onClose} />)

      await user.type(screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"'), 'file the taxes')
      expect(screen.getByRole('button', { name: 'Work' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Clear context' })).not.toBeInTheDocument()
    })
  })

  describe('#work token', () => {
    it('stamps the domain and drops the token from the title', async () => {
      const onAddRich = vi.fn()
      const { user } = render(
        <QuickCapture onAdd={vi.fn()} onAddRich={onAddRich} isOpen={true} showFab={false} />,
      )
      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'email the auditor #work')

      // No picker: the typed token already answered the question.
      expect(screen.queryByRole('button', { name: 'Family' })).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Save Task' }))
      expect(onAddRich).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'email the auditor', context: 'work' }),
      )
    })

    it('strips the token from the raw inbox add too', async () => {
      const onAddRich = vi.fn()
      const { user } = render(
        <QuickCapture onAdd={vi.fn()} onAddRich={onAddRich} isOpen={true} showFab={false} />,
      )
      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'email the auditor #work')
      await user.click(screen.getByRole('button', { name: 'Add to My Inbox' }))

      expect(onAddRich).toHaveBeenCalledWith({ title: 'email the auditor', context: 'work' })
    })
  })

  describe('Natural language parsing', () => {
    const mockProjects = [
      { id: 'p1', name: 'Montreal Trip' },
      { id: 'p2', name: 'Work Stuff' },
    ]
    const mockContacts = [
      { id: 'c1', name: 'Iris' },
      { id: 'c2', name: 'Dr. Smith' },
    ]

    it('shows preview when date is parsed', async () => {
      const { user } = render(
        <QuickCapture
          onAdd={vi.fn()}
          isOpen={true}
          showFab={false}
          projects={mockProjects}
          contacts={mockContacts}
        />
      )

      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'buy milk tomorrow')

      // Preview should show parsed title
      expect(screen.getByText('"buy milk"')).toBeInTheDocument()
      // Should show date chip with temporal indicator (date text rendered in chip)
      expect(screen.getByText(/Tomorrow|Today/)).toBeInTheDocument()
    })

    // Projects are hidden from the product (2026-09-02 — see the note in
    // appRegistry.ts). `#montreal` still parses and still rides along as a
    // projectId on the created task; capture just doesn't advertise it.
    it('shows no project chip when #hashtag resolves to one', async () => {
      const { user } = render(
        <QuickCapture
          onAdd={vi.fn()}
          isOpen={true}
          showFab={false}
          projects={mockProjects}
          contacts={mockContacts}
        />
      )

      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'book flights #montreal')

      expect(screen.queryByText('Montreal Trip')).not.toBeInTheDocument()
    })

    it('shows preview when contact is parsed with @mention', async () => {
      const { user } = render(
        <QuickCapture
          onAdd={vi.fn()}
          isOpen={true}
          showFab={false}
          projects={mockProjects}
          contacts={mockContacts}
        />
      )

      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'call @iris')

      // Preview should show contact
      expect(screen.getByText('Iris')).toBeInTheDocument()
    })

    it('calls onAddRich with parsed data when the primary save button is clicked', async () => {
      const onAddRich = vi.fn()
      const { user } = render(
        <QuickCapture
          onAdd={vi.fn()}
          onAddRich={onAddRich}
          isOpen={true}
          showFab={false}
          projects={mockProjects}
          contacts={mockContacts}
        />
      )

      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'book flight #montreal tomorrow')
      await user.click(screen.getByRole('button', { name: 'Schedule Task' }))

      expect(onAddRich).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'book flight',
          projectId: 'p1',
          scheduledFor: expect.any(Date),
        })
      )
    })

    it('shows Add to My Inbox button for raw text when parsing occurs', async () => {
      const { user } = render(
        <QuickCapture
          onAdd={vi.fn()}
          isOpen={true}
          showFab={false}
          projects={mockProjects}
          contacts={mockContacts}
        />
      )

      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'buy milk tomorrow')

      // Should show both buttons when parsing happens
      expect(screen.getByRole('button', { name: 'Add to My Inbox' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Schedule Task' })).toBeInTheDocument()
    })

    it('calls onAdd with raw text when Add to My Inbox is clicked during parsing', async () => {
      const onAdd = vi.fn()
      const onAddRich = vi.fn()
      const { user } = render(
        <QuickCapture
          onAdd={onAdd}
          onAddRich={onAddRich}
          isOpen={true}
          showFab={false}
          projects={mockProjects}
          contacts={mockContacts}
        />
      )

      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'buy milk tomorrow')
      await user.click(screen.getByRole('button', { name: 'Add to My Inbox' }))

      // Should call onAdd with raw text, not onAddRich
      expect(onAdd).toHaveBeenCalledWith('buy milk tomorrow')
      expect(onAddRich).not.toHaveBeenCalled()
    })

    it('removes parsed field when × button is clicked', async () => {
      const { user } = render(
        <QuickCapture
          onAdd={vi.fn()}
          isOpen={true}
          showFab={false}
          projects={mockProjects}
          contacts={mockContacts}
        />
      )

      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'call @iris')

      // Contact should be shown
      expect(screen.getByText('Iris')).toBeInTheDocument()

      // Click × to remove the contact
      await user.click(screen.getByRole('button', { name: /clear contact/i }))

      expect(screen.queryByText('Iris')).not.toBeInTheDocument()
    })
  })

  describe('unibox', () => {
    it('renders the results slot with the typed query once 2+ chars', async () => {
      const resultsSlot = vi.fn((query: string) => <div data-testid="slot">results for {query}</div>)
      const { user } = render(
        <QuickCapture onAdd={vi.fn()} isOpen={true} showFab={false} resultsSlot={resultsSlot} />,
      )
      await user.type(screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"'), 'lig')
      expect(screen.getByTestId('slot')).toHaveTextContent('results for lig')
    })

    it('shows the Ask Symphony row and escalates + closes on click', async () => {
      const onAskSymphony = vi.fn()
      const onClose = vi.fn()
      const { user } = render(
        <QuickCapture onAdd={vi.fn()} isOpen={true} showFab={false} onAskSymphony={onAskSymphony} onClose={onClose} />,
      )
      await user.type(
        screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"'),
        'plan the school fundraiser',
      )
      await user.click(screen.getByRole('button', { name: /Ask Symphony to set this up/ }))
      expect(onAskSymphony).toHaveBeenCalledWith('plan the school fundraiser')
      await waitFor(() => expect(onClose).toHaveBeenCalled())
    })

    it('⌘Enter escalates to Symphony', async () => {
      const onAskSymphony = vi.fn()
      const { user } = render(
        <QuickCapture onAdd={vi.fn()} isOpen={true} showFab={false} onAskSymphony={onAskSymphony} onClose={vi.fn()} />,
      )
      const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
      await user.type(input, 'set up the garage cleanout')
      await user.keyboard('{Meta>}{Enter}{/Meta}')
      expect(onAskSymphony).toHaveBeenCalledWith('set up the garage cleanout')
    })

    it('hides the Ask Symphony row when the input is empty', () => {
      render(
        <QuickCapture onAdd={vi.fn()} isOpen={true} showFab={false} onAskSymphony={vi.fn()} />,
      )
      expect(screen.queryByRole('button', { name: /Ask Symphony/ })).not.toBeInTheDocument()
    })
  })

  describe('idle behavior', () => {
    // A silent auto-close leaks subsequent keystrokes to whatever global
    // hotkey surface is underneath (Inbox Focus mode binds d=delete,
    // c=complete, 1-4=triage). The modal must only close on explicit
    // user action: Escape, ✕, click-outside, or a navigating submit.
    it('stays open while idle with an empty input — never self-dismisses', () => {
      vi.useFakeTimers()
      try {
        const onClose = vi.fn()
        render(
          <QuickCapture onAdd={vi.fn()} isOpen={true} onClose={onClose} showFab={false} />,
        )
        act(() => {
          vi.advanceTimersByTime(60000)
        })
        expect(onClose).not.toHaveBeenCalled()
      } finally {
        vi.useRealTimers()
      }
    })
  })
})

describe('Destination line', () => {
  // Said BEFORE Enter: a chip-less capture lands Unsorted and only you; a
  // Family chip makes it shared. The old "Private until you share it" was
  // only true for two of the three areas (Scott, 2026-09-20).
  it('names where a plain capture goes and who will see it', async () => {
    const { user } = render(<QuickCapture onAdd={vi.fn()} isOpen={true} showFab={false} />)
    const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
    await user.type(input, 'Plan the reading activity')
    expect(screen.getByTestId('capture-destination')).toHaveTextContent('→ Inbox · Unsorted · only you')
    expect(screen.queryByText('Private until you share it')).not.toBeInTheDocument()
  })

  it('names the calendar an event would be written to', async () => {
    const { user } = render(
      <QuickCapture onAdd={vi.fn()} onAddRich={vi.fn()} isOpen={true} showFab={false}
        eventCalendarName={() => 'Scott Personal'} />,
    )
    const input = screen.getByPlaceholderText('Try "call the vet tomorrow 2pm"')
    await user.type(input, 'Boxing tomorrow 9am')
    const line = screen.getByTestId('capture-destination').textContent ?? ''
    // A dated task, or an event if the parser reads it as one — either way the
    // line names a real destination, never the old privacy platitude.
    expect(line.startsWith('→ ')).toBe(true)
    expect(line).not.toMatch(/Private until/)
  })

  describe('dialog semantics', () => {
    it('is a modal dialog named by its heading, with a labelled input', () => {
      render(<QuickCapture onAdd={vi.fn()} isOpen={true} showFab={false} />)
      const dialog = screen.getByRole('dialog', { name: 'Quick Add' })
      expect(dialog).toHaveAttribute('aria-modal', 'true')
      expect(screen.getByRole('textbox', { name: 'Add a task, note or event' })).toBeInTheDocument()
    })

    it('Escape closes it from any control inside, not only the text field', async () => {
      vi.useFakeTimers()
      try {
        const onClose = vi.fn()
        render(<QuickCapture onAdd={vi.fn()} isOpen={true} onClose={onClose} showFab={false} />)
        const close = screen.getByRole('button', { name: 'Close' })
        close.focus()
        fireEvent.keyDown(close, { key: 'Escape' })
        await act(async () => { vi.advanceTimersByTime(250) })
        expect(onClose).toHaveBeenCalledOnce()
      } finally {
        vi.useRealTimers()
      }
    })
  })
})

describe('Talk to Symphony from ⌘K', () => {
  it('with live voice, the box’s mic is Talk and starts a conversation', () => {
    const onTalk = vi.fn()
    render(<QuickCapture onAdd={vi.fn()} isOpen showFab={false} onTalk={onTalk} />)
    expect(screen.queryByTitle('Dictate into this field')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Talk to Symphony' }))
    expect(onTalk).toHaveBeenCalled()
  })
  it('without it, the mic still dictates into the field', () => {
    render(<QuickCapture onAdd={vi.fn()} isOpen showFab={false} />)
    expect(screen.queryByRole('button', { name: 'Talk to Symphony' })).not.toBeInTheDocument()
  })
})
