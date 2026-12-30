import { MAX_PRACTICE_ANSWER_LENGTH } from './answer';

export interface PracticeDraft {
  round: number;
  text: string;
  transcript: string;
  attempt: { payload: string; key: string } | null;
}

export function practiceDraftKey(owner: string, session: string) {
  return owner && session ? `interviewer.practice.answer.${owner}.${session}` : '';
}

export function readPracticeDraft(key: string, round: number): PracticeDraft {
  const empty = { round, text: '', transcript: '', attempt: null };
  if (!key) return empty;
  try {
    const stored = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (stored?.round !== round) { sessionStorage.removeItem(key); return empty; }
    return {
      round,
      text: typeof stored.text === 'string' ? stored.text.slice(0, MAX_PRACTICE_ANSWER_LENGTH) : '',
      transcript: typeof stored.transcript === 'string' ? stored.transcript : '',
      attempt: typeof stored.attempt?.payload === 'string' && typeof stored.attempt?.key === 'string' ? stored.attempt : null,
    };
  } catch { return empty; }
}

export function writePracticeDraft(key: string, draft: PracticeDraft) {
  if (!key) return;
  try { sessionStorage.setItem(key, JSON.stringify(draft)); } catch { /* The current editor remains usable. */ }
}

export function clearPracticeDraft(key: string, expectedRound?: number) {
  if (!key) return;
  try {
    if (expectedRound !== undefined && JSON.parse(sessionStorage.getItem(key) || 'null')?.round !== expectedRound) return;
    sessionStorage.removeItem(key);
  } catch { /* The draft can expire with the tab. */ }
}

export function clearPracticeDrafts(owner: string) {
  if (!owner) return;
  const prefix = `interviewer.practice.answer.${owner}.`;
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index--) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(prefix)) sessionStorage.removeItem(key);
    }
  } catch { /* Storage may be disabled by the browser. */ }
}
