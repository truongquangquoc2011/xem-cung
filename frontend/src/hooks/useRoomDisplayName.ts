import { useState } from 'react';
import { loadName } from '../utils';

export function useRoomDisplayName(username: string | null) {
  const [draft, setDraft] = useState<{ username: string | null; value: string }>();
  const [guestName] = useState(loadName);
  const fallback = username ? username.slice(0, 30) : guestName;
  return {
    name: draft && draft.username === username ? draft.value : fallback,
    setName: (value: string) => setDraft({ username, value }),
  };
}
