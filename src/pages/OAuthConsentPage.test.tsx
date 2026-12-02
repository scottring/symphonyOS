import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { OAuthConsentPage } from './OAuthConsentPage'

const oauth = vi.hoisted(() => ({
  getAuthorizationDetails: vi.fn(),
  approveAuthorization: vi.fn(),
  denyAuthorization: vi.fn(),
}))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { oauth } } }))

const assign = vi.fn()
const details = (extra: Record<string, unknown> = {}) => ({
  data: { authorization_id: 'abc', client: { id: 'c', name: 'Claude', uri: '', logo_uri: '' }, user: { id: 'u', email: 'a@b.c' }, scope: '', ...extra },
  error: null,
})

beforeEach(() => {
  vi.clearAllMocks()
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, search: '?authorization_id=abc', assign } })
})

describe('OAuthConsentPage', () => {
  it('says the link is incomplete, and asks Supabase nothing, without an authorization_id', async () => {
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, search: '', assign } })
    render(<OAuthConsentPage />)
    expect(await screen.findByText('This link is incomplete. Start again from Claude.')).toBeInTheDocument()
    expect(oauth.getAuthorizationDetails).not.toHaveBeenCalled()
  })

  it('names the app asking and the account it signs in as', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue(details())
    render(<OAuthConsentPage />)
    expect(await screen.findByRole('heading', { name: 'Claude wants to use Symphony as you' })).toBeInTheDocument()
    expect(screen.getByText(/It signs in as a@b\.c, so your Work and Personal items stay yours\./)).toBeInTheDocument()
    expect(oauth.getAuthorizationDetails).toHaveBeenCalledWith('abc')
  })

  it('Allow approves and goes back to Claude', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue(details())
    oauth.approveAuthorization.mockResolvedValue({ data: { redirect_url: 'https://claude.ai/cb?code=1' }, error: null })
    render(<OAuthConsentPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Allow' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://claude.ai/cb?code=1'))
    expect(oauth.approveAuthorization).toHaveBeenCalledWith('abc', { skipBrowserRedirect: true })
  })

  it('Not now denies and goes back to Claude', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue(details())
    oauth.denyAuthorization.mockResolvedValue({ data: { redirect_url: 'https://claude.ai/cb?error=access_denied' }, error: null })
    render(<OAuthConsentPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://claude.ai/cb?error=access_denied'))
    expect(oauth.denyAuthorization).toHaveBeenCalledWith('abc', { skipBrowserRedirect: true })
  })

  it('goes straight back when consent was already given', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue(details({ redirect_url: 'https://claude.ai/cb?code=2' }))
    render(<OAuthConsentPage />)
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://claude.ai/cb?code=2'))
    expect(screen.queryByRole('button', { name: 'Allow' })).not.toBeInTheDocument()
  })

  it('says the request expired when the lookup fails', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({ data: null, error: { message: 'not found' } })
    render(<OAuthConsentPage />)
    expect(await screen.findByText('This request has expired. Start again from Claude.')).toBeInTheDocument()
  })

  // Anyone can register an app and call it "Claude" (review #4): say where it
  // comes from when it says, and ask the person to approve only what they started.
  it('shows the app’s site and asks the person to approve only what they started', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue(details({ client: { id: 'c', name: 'Claude', uri: 'https://claude.ai/about', logo_uri: '' } }))
    render(<OAuthConsentPage />)
    expect(await screen.findByText('From claude.ai')).toBeInTheDocument()
    expect(screen.getByText('Only allow this if you just connected Symphony from Claude yourself.')).toBeInTheDocument()
  })

  it('says the site is not given when the app names none', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue(details())
    render(<OAuthConsentPage />)
    expect(await screen.findByText('This app did not say which site it is from.')).toBeInTheDocument()
  })
})
