import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DeferPicker } from './DeferPicker'

describe('DeferPicker', () => {
  const mockOnDefer = vi.fn()

  const defaultProps = {
    onDefer: mockOnDefer,
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('rendering', () => {
    it('renders defer button', () => {
      render(<DeferPicker {...defaultProps} />)

      expect(screen.getByRole('button', { name: 'Defer item' })).toBeInTheDocument()
    })
  })

  describe('dropdown', () => {
    it('opens dropdown when button is clicked', () => {
      render(<DeferPicker {...defaultProps} />)

      fireEvent.click(screen.getByRole('button', { name: 'Defer item' }))

      expect(screen.getByText('This Week')).toBeInTheDocument()
      expect(screen.getByText('Later')).toBeInTheDocument()
    })
  })

  describe('defer options', () => {
    it('calls onDefer with "week" when This Week is clicked', () => {
      render(<DeferPicker {...defaultProps} />)

      fireEvent.click(screen.getByRole('button', { name: 'Defer item' }))
      fireEvent.click(screen.getByText('This Week'))

      expect(mockOnDefer).toHaveBeenCalledWith('week')
    })
  })

  describe('closing behavior', () => {
    it('closes dropdown after selecting This Week', () => {
      render(<DeferPicker {...defaultProps} />)

      fireEvent.click(screen.getByRole('button', { name: 'Defer item' }))
      fireEvent.click(screen.getByText('This Week'))

      expect(screen.queryByText('Later')).not.toBeInTheDocument()
    })
  })
})
