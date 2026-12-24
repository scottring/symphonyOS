// src/components/wall-v2/WallV2ListSheetContainer.tsx
//
// Data wiring for the wall's list editor: owns which list is selected, pulls
// that list's items, and maps the sheet's callbacks onto useListItems. Kept
// out of WallV2Shell so the shell doesn't grow another hook's worth of state.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useListItems } from '@/hooks/useListItems';
import { WallV2ListSheet, type WallListSummary } from './WallV2ListSheet';
import type { List } from '@/types/list';

import { PackingBoard } from '../today-picture/Packing';
import { KioskPaged } from './activity/KioskPaged';
import { isFamilyPackingList, previousPackingList } from '@/lib/packing/rows';

interface Props {
  members?: {id:string; name:string}[]
  userId?:string
  lists: List[];
  initialListId: string | null;
  pinnedIds: string[];
  onTogglePin: (id: string) => void;
  /** Surface a failed mutation — the shell passes its flash-toast helper. */
  onError: (message: string) => void;
  onClose: () => void;
}

export function WallV2ListSheetContainer({
  members=[], userId, lists: available, initialListId, pinnedIds, onTogglePin, onError, onClose,
}: Props) {
  const lists = useMemo(() => {
    const recent = available.filter(isFamilyPackingList)
      .filter(l => Date.now() - l.createdAt.getTime() < 14 * 86400000)
      .sort((a,b) => b.createdAt.getTime() - a.createdAt.getTime())
    return [...recent, ...available.filter(l => !recent.includes(l))]
  }, [available])
  const [selectedListId, setSelectedListId] = useState<string | null>(
    initialListId ?? lists[0]?.id ?? null,
  );
  const packing = userId && lists.find((l) => l.id === selectedListId && isFamilyPackingList(l));
  const { items, addItem, updateItem, deleteItem, clearCompleted, error, loading } =
    useListItems(packing ? null : selectedListId);

  // Track the last-surfaced error so we only call onError once per unique error,
  // regardless of whether the caller's onError reference is stable.
  const lastErrorRef = useRef<string | null>(null);

  // When lists arrive after the container mounts (before lists is non-empty),
  // select the first one if nothing is selected yet.
  useEffect(() => {
    if (selectedListId === null && lists.length > 0) {
      setSelectedListId(initialListId ?? lists[0].id);
    }
  }, [selectedListId, lists, initialListId]);

  // Reset the error ref when switching lists so a new list gets a clean slate.
  // If a different list has the same error message, it will now be shown.
  useEffect(() => {
    lastErrorRef.current = null;
  }, [selectedListId]);

  // useListItems rolls its optimistic update back on failure; without this the
  // row would just silently reappear and nobody would know why. Guard with a ref
  // so we don't re-fire on every re-render if onError is unstable.
  useEffect(() => {
    if (error && error !== lastErrorRef.current) {
      lastErrorRef.current = error;
      onError(`Couldn't save — ${error}`);
    }
  }, [error, onError]);

  const summaries = useMemo<WallListSummary[]>(
    () => lists.map((list) => ({
      id: list.id,
      title: list.title,
      // Only the selected list's items are loaded, so other rows show null
      // (unknown count) rather than a stale or wrong one.
      openCount: !packing && list.id === selectedListId ? items.filter((i) => !i.completed).length : null,
    })),
    [lists, selectedListId, items, packing],
  );

  return (
    <WallV2ListSheet
      packing={packing && userId ? <div className="nyPackWall"><PackingBoard key={packing.id+userId} members={members} title={packing.title} listId={packing.id} userId={userId} previousListId={previousPackingList(lists, packing.id)?.id}
        frame={(items, view) => <KioskPaged resetKey={view} label="Packing pages">{items}</KioskPaged>} /></div> : undefined}
      lists={summaries}
      selectedListId={selectedListId}
      onSelectList={setSelectedListId}
      items={items}
      loading={loading}
      pinnedIds={pinnedIds}
      onTogglePin={onTogglePin}
      onAdd={(text) => void addItem({ text })}
      onToggle={(id, completed) => void updateItem(id, { completed })}
      onEditText={(id, text) => void updateItem(id, { text })}
      onDelete={(id) => void deleteItem(id)}
      onClearDone={() => void clearCompleted()}
      onClose={onClose}
    />
  );
}
