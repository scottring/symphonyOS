import { supabase } from '@/lib/supabase'
import type { ProactiveSuggestion } from '@/types/proactiveSuggestion'

/**
 * The DB writes for a suggestion's lifecycle, in one place. Previously
 * duplicated verbatim between useProactiveSuggestions and useEntityContext
 * (whose copy carried a comment acknowledging it); useUnpromptedSuggestions
 * would have been a third copy.
 *
 * These are plain async functions, not hooks — callers own their own optimistic
 * state updates.
 */

/** Mark acted + append to action_history. */
export async function actOnSuggestionDb(
  userId: string,
  suggestion: ProactiveSuggestion,
  actionDetail?: string,
  outcome?: string,
): Promise<void> {
  const now = new Date().toISOString()
  await supabase
    .from('proactive_suggestions')
    .update({ status: 'acted', acted_at: now, updated_at: now })
    .eq('id', suggestion.id)

  await supabase.from('action_history').insert({
    user_id: userId,
    entity_type: suggestion.entityType,
    entity_id: suggestion.entityId,
    action_type: suggestion.actionType || suggestion.suggestionType,
    detail: actionDetail || suggestion.title,
    outcome: outcome || null,
  })
}

export async function dismissSuggestionDb(suggestionId: string): Promise<void> {
  const now = new Date().toISOString()
  await supabase
    .from('proactive_suggestions')
    .update({ status: 'dismissed', dismissed_at: now, updated_at: now })
    .eq('id', suggestionId)
}
