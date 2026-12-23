import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import path from 'path'
import { vaultApplicationsPlugin } from './vite/plugin-vault-applications'

const VENDOR_CHUNKS: [name: string, packages: RegExp][] = [
  ['vendor-react', /\/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//],
  ['vendor-supabase', /\/node_modules\/@supabase\//],
  ['vendor-tiptap', /\/node_modules\/(@tiptap|prosemirror-[a-z-]+|linkifyjs|use-sync-external-store)\//],
  ['vendor-dnd', /\/node_modules\/@dnd-kit\//],
  // Session replay is half of Sentry and is fetched after the page has drawn.
  ['vendor-sentry-replay', /\/node_modules\/@sentry-internal\/(replay|replay-canvas|feedback)\//],
  ['vendor-sentry', /\/node_modules\/(@sentry|@sentry-internal)\//],
]

// Keep source maps out of ordinary builds. Only an explicitly configured
// release may send build artifacts to an external error tracker.
const uploadMaps = process.env.NODE_ENV === 'production'
  && process.env.SENTRY_UPLOAD_SOURCEMAPS === 'true' && !!process.env.SENTRY_AUTH_TOKEN

export default defineConfig({
  plugins: [
    react(),
    vaultApplicationsPlugin(),
    // Add Sentry plugin for production builds
    uploadMaps && sentryVitePlugin({
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      authToken: process.env.SENTRY_AUTH_TOKEN,
      telemetry: false,
    }),
  ],
  server: {
    watch: {
      // Don't watch sibling git worktrees / scratch dirs. Builds inside
      // them otherwise spam full page reloads and, over a long-running
      // session, accumulate Fast-Refresh failures that corrupt HMR state.
      //
      // Anchored to THIS root on purpose. As bare `**/.worktrees/**` globs
      // they also matched every file of a dev server started INSIDE a
      // worktree (`.worktrees/<task>/src/...`), which then watched nothing:
      // edits never reached the browser until a restart (2026-09-05).
      ignored: [
        `${path.resolve(__dirname, '.claude/worktrees')}/**`,
        `${path.resolve(__dirname, '.worktrees')}/**`,
        `${path.resolve(__dirname, '.clone')}/**`,
        `${path.resolve(__dirname, 'playwright-report')}/**`,
      ],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    // The scenery veils are small enough to be inlined, which put all eighteen
    // (as text that does not compress) in every page's code to show one.
    assetsInlineLimit: (file) => (file.includes('/assets/scenery/') ? false : undefined),
    sourcemap: uploadMaps ? 'hidden' : false,
    rollupOptions: {
      output: {
        // Libraries that change rarely get files of their own. Matched by path
        // and not by package name: listed by name, React's jsx runtime landed
        // in vendor-tiptap, so every page fetched the whole note editor.
        manualChunks(id) {
          if (!id.includes('/node_modules/')) return undefined
          return VENDOR_CHUNKS.find(([, packages]) => packages.test(id))?.[0]
        },
      },
    },
  },
})
