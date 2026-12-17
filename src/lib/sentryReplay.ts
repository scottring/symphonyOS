import { addIntegration, replayIntegration } from '@sentry/react'

/** Session replay, half of Sentry's size, added once the page has drawn. */
addIntegration(replayIntegration({
  maskAllText: true,
  blockAllMedia: true,
}))
