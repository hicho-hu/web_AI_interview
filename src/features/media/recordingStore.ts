import { fixWebmDuration } from '@fix-webm-duration/fix';
import type { CaptionCue } from './captions';
import type { Utterance } from './voiceActivity';

export interface SessionRecording {
  id: string;
  userId: string;
  interviewId: string;
  mode: 'VOICE' | 'VIDEO';
  startedAt: string;
  durationMs: number;
  status: 'recording' | 'saved' | 'interrupted';
  audioType: string;
  videoType?: string;
  uploadedAudioId?: string;
  uploadedVideoId?: string;
  uploadedCaptionsId?: string;
  captions?: CaptionCue[];
}
export interface AnswerDraft {
  id: string;
  turnId: string;
  turnNo: number;
  blob: Blob;
  duration: number;
  parts: Utterance[];
  revision: number;
  requestKey: string;
  committed: boolean;
  endSession?: boolean;
  assetId?: string;
  supplementTo?: string;
  skipQuestion?: boolean;
  body?: {
    asset_id?: string;
    client_duration_ms: number;
    end_session?: boolean;
    supplement_to_turn_id?: string;
    skip_question?: boolean;
    live_transcript_id?: string;
  };
}
interface StoredAnswer extends AnswerDraft {
  userId: string;
  interviewId: string;
  savedAt: number;
}

type Kind = 'audio' | 'video';
let connection: Promise<IDBDatabase> | null = null;
function db() {
  connection ||= new Promise((resolve, reject) => {
    const open = indexedDB.open('interview-session-recordings', 2);
    let blocked = false;
    open.onblocked = () => {
      blocked = true;
      connection = null;
      reject(new Error('请关闭其他面试页面后重试本地备份'));
    };
    open.onupgradeneeded = () => {
      const database = open.result;
      if (!database.objectStoreNames.contains('sessions')) database.createObjectStore('sessions', { keyPath: 'id' });
      if (!database.objectStoreNames.contains('chunks')) database.createObjectStore('chunks', { keyPath: ['sessionId', 'kind', 'index'] });
      if (!database.objectStoreNames.contains('answers')) database.createObjectStore('answers', { keyPath: ['userId', 'interviewId', 'id'] });
    };
    open.onsuccess = () => {
      if (blocked) { open.result.close(); return; }
      open.result.onversionchange = () => { open.result.close(); connection = null; };
      resolve(open.result);
    };
    open.onerror = () => { connection = null; reject(open.error); };
  });
  return connection;
}
async function write(store: string, value: unknown) {
  const database = await db();
  return new Promise<void>((resolve, reject) => {
    const tx = database.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
function answersRange(userId: string, interviewId?: string) {
  return IDBKeyRange.bound([userId, interviewId || '', ''], [userId, interviewId || '\uffff', '\uffff']);
}
async function all<T>(store: string, range?: IDBKeyRange): Promise<T[]> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const request = database.transaction(store).objectStore(store).getAll(range);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export const recordingStore = {
  save: (session: SessionRecording) => write('sessions', session),
  saveAnswer: (userId: string, interviewId: string, answer: AnswerDraft) =>
    write('answers', { ...answer, userId, interviewId, savedAt: Date.now() } satisfies StoredAnswer),
  async answerDrafts(userId: string, interviewId: string) {
    return (await all<StoredAnswer>('answers', answersRange(userId, interviewId)))
      .sort((left, right) => right.savedAt - left.savedAt);
  },
  async removeAnswer(userId: string, interviewId: string, answerId: string) {
    const database = await db();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction('answers', 'readwrite');
      tx.objectStore('answers').delete([userId, interviewId, answerId]);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  },
  append: (sessionId: string, kind: Kind, index: number, blob: Blob) =>
    write('chunks', { sessionId, kind, index, blob }),
  async list(userId: string, interviewId: string) {
    return (await all<SessionRecording>('sessions'))
      .filter((s) => s.userId === userId && s.interviewId === interviewId)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  },
  async blob(session: SessionRecording, kind: Kind) {
    const database = await db();
    const chunks = await new Promise<{ index: number; blob: Blob }[]>((resolve, reject) => {
      const range = IDBKeyRange.bound([session.id, kind, 0], [session.id, kind, Number.MAX_SAFE_INTEGER]);
      const request = database.transaction('chunks').objectStore('chunks').getAll(range);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const blob = new Blob(
      chunks.sort((a, b) => a.index - b.index).map((c) => c.blob),
      { type: kind === 'audio' ? session.audioType : session.videoType },
    );
    return blob.type.includes('webm') && session.durationMs > 0
      ? fixWebmDuration(blob, session.durationMs, { logger: false })
      : blob;
  },
  async erase(userId: string, interviewId?: string) {
    const sessions = (await all<SessionRecording>('sessions')).filter(
      (s) => s.userId === userId && (!interviewId || s.interviewId === interviewId),
    );
    const database = await db();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(['sessions', 'chunks', 'answers'], 'readwrite');
      tx.objectStore('answers').delete(answersRange(userId, interviewId));
      for (const s of sessions) {
        tx.objectStore('sessions').delete(s.id);
        for (const kind of ['audio', 'video'])
          tx.objectStore('chunks').delete(
            IDBKeyRange.bound([s.id, kind, 0], [s.id, kind, Number.MAX_SAFE_INTEGER]),
          );
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },
};
