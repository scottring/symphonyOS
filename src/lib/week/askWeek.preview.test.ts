import { expect, it, vi } from 'vitest'
import { weekFunctionName } from './askWeek'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/agentStream', () => ({ agentFunctionName: () => 'usual-agent' }))

it('keeps the temporary Week connection off live domains and other projects', () => {
  const preview = 'https://symphony-rebuild-abcdef123-scottrings-projects.vercel.app'
  expect(weekFunctionName(preview)).toBe('week-draft-preview-1227')
  for (const origin of [
    'https://app.symphony-os.com', 'http://localhost:5195', preview + '.example.com',
    preview.replace('abcdef123', 'git-main'), preview.replace('scottrings', 'someone'),
  ]) expect(weekFunctionName(origin)).toBe('usual-agent')
})
