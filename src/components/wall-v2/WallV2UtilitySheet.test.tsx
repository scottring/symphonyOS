import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { WallV2UtilitySheet } from './WallV2UtilitySheet';

const props = () => ({
  hideRoutines: false, isDark: false, refreshing: false,
  onGuestMode: vi.fn(), onRefresh: vi.fn(), onToggleHideRoutines: vi.fn(),
  onToggleTheme: vi.fn(), onClose: vi.fn(),
});

describe('WallV2UtilitySheet', () => {
  it('renders all four utilities and fires their callbacks', () => {
    const p = props();
    render(<WallV2UtilitySheet {...p} />);
    fireEvent.click(screen.getByText('Guest mode'));
    expect(p.onGuestMode).toHaveBeenCalled();
    fireEvent.click(screen.getByText('Refresh'));
    expect(p.onRefresh).toHaveBeenCalled();
    fireEvent.click(screen.getByText(/hide daily routines/i));
    expect(p.onToggleHideRoutines).toHaveBeenCalled();
    fireEvent.click(screen.getByText(/night theme/i));
    expect(p.onToggleTheme).toHaveBeenCalled();
  });
  it('closes on scrim tap', () => {
    const p = props();
    render(<WallV2UtilitySheet {...p} />);
    fireEvent.click(screen.getByTestId('utility-scrim'));
    expect(p.onClose).toHaveBeenCalled();
  });
  it('labels flip with state', () => {
    const p = { ...props(), hideRoutines: true, isDark: true };
    render(<WallV2UtilitySheet {...p} />);
    expect(screen.getByText(/show daily routines/i)).toBeInTheDocument();
    expect(screen.getByText(/day theme/i)).toBeInTheDocument();
  });
  it('RefreshCw icon spins when refreshing', () => {
    const p = props();
    const { rerender } = render(<WallV2UtilitySheet {...p} />);
    const refreshButton = screen.getByText('Refresh').closest('button');
    const icon = refreshButton?.querySelector('svg');
    expect(icon?.getAttribute('class')).not.toContain('animate-spin');
    rerender(<WallV2UtilitySheet {...p} refreshing={true} />);
    const updatedIcon = refreshButton?.querySelector('svg');
    expect(updatedIcon?.getAttribute('class')).toContain('animate-spin');
  });
});

describe('wall pairing', () => {
  it('opens a touch keyboard for a personal login and can cancel without claiming', () => {
    const p = props()
    render(<WallV2UtilitySheet {...p} personId="parent" />)
    fireEvent.click(screen.getByRole('button', { name: 'Pair this display' }))
    const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
    const field = screen.getByLabelText('Pairing code')
    for (const k of 'A5Z') tap(k)
    tap('Backspace')
    expect(field).toHaveValue('A5')
    tap('Clear')
    expect(field).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Pair this display' })).toBeDisabled()
    for (const k of 'QX273B') tap(k)
    expect(field).toHaveValue('QX273B')
    expect(screen.getByRole('button', { name: 'Pair this display' })).toBeEnabled()
    tap('Cancel')
    expect(p.onClose).toHaveBeenCalledOnce()
  })

  it('does not offer a pairing action on an already paired wall', () => {
    render(<WallV2UtilitySheet {...props()} />)
    expect(screen.queryByText('Pair this display')).toBeNull()
  })
})
