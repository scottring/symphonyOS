import { useState, useEffect, useCallback, useMemo } from 'react'
import { supabase } from '@/lib/supabase'
import { showToast } from '@/hooks/useToast'
import { useAuth } from '@/hooks/useAuth'
import { shareInFlight } from '@/lib/sharedRequest'
import type { List, DbList, ListCategory, ListVisibility } from '@/types/list'

function dbListToList(dbList: DbList): List {
  return {
    id: dbList.id,
    title: dbList.title,
    icon: dbList.icon ?? undefined,
    category: dbList.category,
    visibility: dbList.visibility,
    hiddenFrom: dbList.hidden_from ?? undefined,
    sortOrder: dbList.sort_order,
    externalId: dbList.external_id ?? undefined,
    externalSource: dbList.external_source ?? undefined,
    showOnToday: dbList.show_on_today ?? false,
    createdAt: new Date(dbList.created_at),
    updatedAt: new Date(dbList.updated_at),
  }
}

export function useLists(refreshKey = false) {
  const { user } = useAuth()
  const [lists, setLists] = useState<List[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Fetch lists on mount and when user changes
  useEffect(() => {
    if (!user) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clearing on auth change is valid
      setLists([])
      setLoading(false)
      return
    }

    async function fetchLists() {
      if (!user) return

      setLoading(true)
      setError(null)

      // Fetch lists: own lists + family-visible lists
      // We'll filter out hidden lists client-side since PostgREST doesn't support NOT contains in OR
      // One trip shared by the instances that ask at once (shareInFlight, sharedRequest.ts).
      const userId = user.id
      const { data, error: fetchError } = await shareInFlight(`lists:${userId}`, () => supabase
        .from('lists')
        .select('*')
        .or(`user_id.eq.${userId},visibility.eq.family`)
        .order('sort_order', { ascending: true })
        .order('title', { ascending: true }))

      if (fetchError) {
        setError(fetchError.message)
        setLoading(false)
        return
      }

      // Filter out family lists that are hidden from this user
      const filteredLists = (data as DbList[]).filter(list => {
        // Include if it's the user's own list
        if (list.user_id === user.id) return true
        // Include if it's a family list AND not hidden from this user
        if (list.visibility === 'family') {
          return !list.hidden_from || !list.hidden_from.includes(user.id)
        }
        return false
      })

      setLists(filteredLists.map(dbListToList))
      setLoading(false)
    }

    fetchLists()
  }, [user, refreshKey])

  const addList = useCallback(async (list: {
    title: string
    icon?: string
    category?: ListCategory
    visibility?: ListVisibility
    hiddenFrom?: string[]
  }) => {
    if (!user) return null

    // Determine next sort order
    const maxSortOrder = lists.length > 0 ? Math.max(...lists.map((l) => l.sortOrder)) : 0

    // Optimistic update
    const tempId = crypto.randomUUID()
    const optimisticList: List = {
      id: tempId,
      title: list.title,
      icon: list.icon,
      category: list.category ?? 'other',
      visibility: list.visibility ?? 'self',
      hiddenFrom: list.hiddenFrom,
      sortOrder: maxSortOrder + 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    }
    setLists((prev) => [...prev, optimisticList])

    const { data, error: insertError } = await supabase
      .from('lists')
      .insert({
        user_id: user.id,
        title: list.title,
        icon: list.icon ?? null,
        category: list.category ?? 'other',
        visibility: list.visibility ?? 'self',
        hidden_from: list.hiddenFrom ?? null,
        sort_order: maxSortOrder + 1,
      })
      .select()
      .single()

    if (insertError) {
      // Rollback on error
      setLists((prev) => prev.filter((l) => l.id !== tempId))
      setError(insertError.message)
      showToast("Couldn't create the list. Please try again.", 'error')
      return null
    }

    // Replace optimistic list with real one
    const realList = dbListToList(data as DbList)
    setLists((prev) => prev.map((l) => (l.id === tempId ? realList : l)))

    return realList
  }, [user, lists])

  const updateList = useCallback(async (id: string, updates: Partial<List>) => {
    const list = lists.find((l) => l.id === id)
    if (!list) return

    // Optimistic update
    setLists((prev) =>
      prev.map((l) => (l.id === id ? { ...l, ...updates, updatedAt: new Date() } : l))
    )

    // Convert List updates to DB format
    const dbUpdates: Record<string, unknown> = {}
    if (updates.title !== undefined) dbUpdates.title = updates.title
    if (updates.icon !== undefined) dbUpdates.icon = updates.icon ?? null
    if (updates.category !== undefined) dbUpdates.category = updates.category
    if (updates.visibility !== undefined) dbUpdates.visibility = updates.visibility
    if (updates.hiddenFrom !== undefined) dbUpdates.hidden_from = updates.hiddenFrom ?? null
    if (updates.sortOrder !== undefined) dbUpdates.sort_order = updates.sortOrder
    if (updates.showOnToday !== undefined) dbUpdates.show_on_today = updates.showOnToday

    const { error: updateError } = await supabase
      .from('lists')
      .update(dbUpdates)
      .eq('id', id)

    if (updateError) {
      // Rollback on error
      setLists((prev) => prev.map((l) => (l.id === id ? list : l)))
      setError(updateError.message)
      showToast("Couldn't save that change to the list.", 'error')
    }
  }, [lists])

  const deleteList = useCallback(async (id: string) => {
    // Save for rollback
    const listToDelete = lists.find((l) => l.id === id)
    if (!listToDelete) return

    // Optimistic update
    setLists((prev) => prev.filter((l) => l.id !== id))

    const { error: deleteError } = await supabase
      .from('lists')
      .delete()
      .eq('id', id)

    if (deleteError) {
      // Rollback on error
      setLists((prev) => [...prev, listToDelete])
      setError(deleteError.message)
      showToast("Couldn't delete the list.", 'error')
    }
  }, [lists])

  // Reorder lists (update sort_order)
  const reorderLists = useCallback(async (listIds: string[]) => {
    const originalLists = [...lists]

    // Optimistic update - reorder based on new array order
    setLists((prev) => {
      const reordered = listIds.map((id, index) => {
        const list = prev.find((l) => l.id === id)
        return list ? { ...list, sortOrder: index } : null
      }).filter((l): l is List => l !== null)

      // Keep any lists not in the reorder array
      const notReordered = prev.filter((l) => !listIds.includes(l.id))
      return [...reordered, ...notReordered]
    })

    // Update each list's sort_order in DB
    const updates = listIds.map((id, index) => ({
      id,
      sort_order: index,
    }))

    for (const update of updates) {
      const { error: updateError } = await supabase
        .from('lists')
        .update({ sort_order: update.sort_order })
        .eq('id', update.id)

      if (updateError) {
        // Rollback on error
        setLists(originalLists)
        setError(updateError.message)
        showToast("Couldn't save that change to the list.", 'error')
        return
      }
    }
  }, [lists])

  // Search lists by title (case-insensitive)
  const searchLists = useCallback((query: string): List[] => {
    if (!query.trim()) return lists
    const lowerQuery = query.toLowerCase()
    return lists.filter((l) => l.title.toLowerCase().includes(lowerQuery))
  }, [lists])

  // Get list by ID
  const getListById = useCallback((id: string): List | undefined => {
    return lists.find((l) => l.id === id)
  }, [lists])

  // Get lists by category
  const getListsByCategory = useCallback((category: ListCategory): List[] => {
    return lists.filter((l) => l.category === category)
  }, [lists])

  // Get lists grouped by category
  const listsByCategory = useMemo(() => {
    const grouped: Record<ListCategory, List[]> = {
      entertainment: [],
      food_drink: [],
      shopping: [],
      travel: [],
      family_info: [],
      home: [],
      other: [],
    }

    for (const list of lists) {
      grouped[list.category].push(list)
    }

    return grouped
  }, [lists])

  // Create a lists map for efficient lookup
  const listsMap = useMemo(() => {
    const map = new Map<string, List>()
    for (const list of lists) {
      map.set(list.id, list)
    }
    return map
  }, [lists])

  return {
    lists,
    listsMap,
    listsByCategory,
    loading,
    error,
    addList,
    updateList,
    deleteList,
    reorderLists,
    searchLists,
    getListById,
    getListsByCategory,
  }
}
