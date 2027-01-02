import { useEffect, useRef, useState } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { WAITLIST_URL } from '@/lib/signupGate'
import { SUPPORT_EMAIL, readAuthEmailFlow, type AuthCallbackError } from '@/lib/authCallback'
import { EmailLinkProblem } from '@/components/auth/EmailLinkProblem'

interface AuthFormProps {
  /** A banner shown above the form fields — e.g. after a session ended
   *  unexpectedly, so the sign-in card explains why the user landed here. */
  message?: string
  /** An email link that came back broken (read from the URL by AuthGate).
   *  When set, the card explains it first and offers a way forward. */
  callbackError?: AuthCallbackError
}

export function AuthForm({ message, callbackError }: AuthFormProps = {}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSignUp, setIsSignUp] = useState(false)
  const [isForgotPassword, setIsForgotPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // What went RIGHT, kept apart from `error`: success used to be an error
  // string that happened to contain "Check your email", and the styling
  // sniffed for that phrase.
  //
  // 'signup-sent' never claims a mail went out. Supabase answers a sign-up
  // for an address that already has a confirmed account with the same
  // success and sends nothing, so the notice covers both cases without
  // saying which one this is (saying so would reveal who has an account).
  const [notice, setNotice] = useState<'signup-sent' | 'reset-sent' | null>(null)
  // The invite gate is not a fault the user can retry away, so it reads as
  // an explanation with a way forward rather than a red failure.
  const [inviteOnly, setInviteOnly] = useState(false)
  // A sign-up failure we can't explain: offer support rather than a guess.
  const [unexpected, setUnexpected] = useState(false)
  const [loading, setLoading] = useState(false)
  // The broken-link explanation, until the user moves on to sign in.
  const [linkProblem, setLinkProblem] = useState<AuthCallbackError | null>(callbackError ?? null)
  // Which kind of email this browser last asked for (confirmation or reset):
  // an expired link of either kind arrives as the same otp_expired.
  const [linkFlow] = useState(() => readAuthEmailFlow())
  const emailRef = useRef<HTMLInputElement>(null)
  const focusEmailRef = useRef(false)
  const { signInWithEmail, signUpWithEmail, resetPassword, resendConfirmation } = useAuth()

  // Leaving the broken-link view removes the button that had focus; put the
  // keyboard on the sign-in email field instead of dropping it on the page.
  useEffect(() => {
    if (!linkProblem && focusEmailRef.current) {
      focusEmailRef.current = false
      emailRef.current?.focus()
    }
  }, [linkProblem])

  const leaveLinkProblem = () => {
    focusEmailRef.current = true
    setIsSignUp(false)
    setIsForgotPassword(false)
    setError(null)
    setNotice(null)
    setLinkProblem(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setNotice(null)
    setInviteOnly(false)
    setUnexpected(false)
    setLoading(true)

    if (isForgotPassword) {
      const { error } = await resetPassword(email)
      if (error) {
        setError(error.message)
      } else {
        setNotice('reset-sent')
      }
      setLoading(false)
      return
    }

    if (isSignUp) {
      const { error } = await signUpWithEmail(email, password)
      if (error) {
        setError(error.message)
        setInviteOnly(Boolean(error.inviteOnly))
        setUnexpected(Boolean(error.unexpected))
      } else {
        setNotice('signup-sent')
      }
      setLoading(false)
      return
    }

    const { error } = await signInWithEmail(email, password)
    if (error) {
      setError(error.message)
    }

    setLoading(false)
  }

  // Mode switches keep the email: someone who just tried to sign up with an
  // address they already use should not have to type it again.
  const showSignIn = () => { setIsSignUp(false); setIsForgotPassword(false); setError(null); setNotice(null) }
  const showReset = () => { setIsSignUp(false); setIsForgotPassword(true); setError(null); setNotice(null) }

  return (
    <div className="min-h-screen bg-bg-base flex flex-col items-center justify-center px-6 py-12">
      <div className="w-full max-w-md">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-3 mb-2">
            <img
              src="/symphony-logo.png"
              alt="Symphony Logo"
              className="w-12 h-12"
            />
            <h1 className="font-display text-3xl text-neutral-900">
              Symphony
            </h1>
          </div>
          <p className="text-neutral-600">A map of your mind, or the one your family shares</p>
        </div>

        {/* Form card */}
        <div className="card p-8">
          {linkProblem ? (
            <EmailLinkProblem
              problem={linkProblem}
              email={email}
              onEmailChange={setEmail}
              onResend={resendConfirmation}
              onSendReset={resetPassword}
              initialFlow={linkFlow}
              onSignIn={leaveLinkProblem}
            />
          ) : (<>
          {message && (
            <div className="mb-5 p-3 rounded-lg text-sm bg-primary-50 text-primary-700">
              {message}
            </div>
          )}
          <h2 className="font-display text-xl font-medium text-neutral-800 mb-6 text-center">
            {isForgotPassword ? 'Reset Password' : isSignUp ? 'Create Account' : 'Sign In'}
          </h2>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <label htmlFor="email" className="block text-sm font-medium text-neutral-600">
                Email
              </label>
              <input
                ref={emailRef}
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-base"
                autoComplete="email"
                placeholder="you@example.com"
                required
              />
            </div>

            {!isForgotPassword && (
              <div className="space-y-2">
                <label htmlFor="password" className="block text-sm font-medium text-neutral-600">
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input-base"
                  autoComplete={isSignUp ? 'new-password' : 'current-password'}
                  placeholder={isSignUp ? 'At least 6 characters' : undefined}
                  required
                  minLength={6}
                />
              </div>
            )}

            {error && inviteOnly && (
              <div role="status" className="p-3 rounded-lg text-sm bg-primary-50 text-primary-700">
                <p>{error}</p>
                <a
                  href={WAITLIST_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-block font-medium underline hover:no-underline"
                >
                  Request an invite
                </a>
              </div>
            )}

            {error && !inviteOnly && (
              <div role="alert" className="p-3 rounded-lg text-sm bg-danger-50 text-danger-700">
                {unexpected ? (
                  <>
                    <p>{error}</p>
                    <a
                      href={`mailto:${SUPPORT_EMAIL}`}
                      className="mt-2 inline-block font-medium underline hover:no-underline"
                    >
                      Email {SUPPORT_EMAIL}
                    </a>
                  </>
                ) : (
                  error
                )}
              </div>
            )}

            {notice === 'reset-sent' && (
              <div role="status" className="p-3 rounded-lg text-sm bg-success-50 text-success-700">
                Check your email for a password reset link!
              </div>
            )}

            {notice === 'signup-sent' && (
              <div role="status" className="p-3 rounded-lg text-sm bg-success-50 text-success-700">
                <p className="font-medium">Check your inbox</p>
                <p className="mt-1">
                  If this email is new to Symphony, a confirmation link is on its way. If you already have an account, sign in instead.
                </p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                  <button type="button" onClick={showSignIn} className="font-medium underline hover:no-underline">
                    Sign in
                  </button>
                  <button type="button" onClick={showReset} className="font-medium underline hover:no-underline">
                    Reset my password
                  </button>
                </div>
                <p className="mt-2 text-xs">
                  Nothing after a few minutes? Check spam, or sign in if you&rsquo;ve used Symphony before.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full btn-primary py-3 text-base font-medium rounded-xl
                         disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="animate-spin w-5 h-5" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  <span>{isForgotPassword ? 'Sending...' : isSignUp ? 'Creating account...' : 'Signing in...'}</span>
                </span>
              ) : (
                isForgotPassword ? 'Send Reset Link' : isSignUp ? 'Create Account' : 'Sign In'
              )}
            </button>
          </form>

          {/* Forgot password link (only on sign in) */}
          {!isSignUp && !isForgotPassword && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => { setIsForgotPassword(true); setError(null); setNotice(null) }}
                className="text-sm text-neutral-500 hover:text-primary-600"
              >
                Forgot your password?
              </button>
            </div>
          )}

          <div className="mt-6 pt-5 border-t border-neutral-100">
            <p className="text-center text-sm text-neutral-500">
              {isForgotPassword ? (
                <>
                  Remember your password?{' '}
                  <button
                    type="button"
                    onClick={() => { setIsForgotPassword(false); setError(null); setNotice(null) }}
                    className="text-primary-600 font-medium hover:text-primary-700"
                  >
                    Sign In
                  </button>
                </>
              ) : (
                <>
                  {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
                  <button
                    type="button"
                    onClick={() => { setIsSignUp(!isSignUp); setError(null); setNotice(null) }}
                    className="text-primary-600 font-medium hover:text-primary-700"
                  >
                    {isSignUp ? 'Sign In' : 'Sign Up'}
                  </button>
                </>
              )}
            </p>
            {isSignUp && (
              <p className="mt-3 text-xs text-neutral-400">
                By creating an account you agree to how Symphony handles your data, described in the{' '}
                <a
                  href="https://www.symphony-os.com/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-neutral-500 underline hover:text-neutral-700"
                >
                  privacy page
                </a>.
              </p>
            )}
          </div>
          </>)}
        </div>
      </div>
    </div>
  )
}
