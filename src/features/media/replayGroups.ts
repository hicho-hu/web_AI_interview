import type { MediaAsset } from '../../types/domain';
import type { SessionRecording } from './recordingStore';

export interface ReplayGroup {
  id: string;
  startedAt?: string;
  session?: SessionRecording;
  audio?: MediaAsset;
  video?: MediaAsset;
  captions?: MediaAsset;
}

const trackTypes = {
  SESSION_AUDIO: 'audio',
  SESSION_VIDEO: 'video',
  SESSION_CAPTIONS: 'captions',
} as const;

export function replayGroups(local: SessionRecording[], remote: MediaAsset[]): ReplayGroup[] {
  const groups = new Map<string, ReplayGroup>();
  const localAssets = new Map<string, string>();
  for (const session of local) {
    groups.set(session.id, { id: session.id, startedAt: session.startedAt, session });
    for (const asset of [session.uploadedAudioId, session.uploadedVideoId, session.uploadedCaptionsId])
      if (asset) localAssets.set(asset, session.id);
  }
  const ready = remote.filter((asset) => asset.status === 'READY' && asset.media_type in trackTypes);
  const ungrouped = ready.filter((asset) => !asset.recording_id && !localAssets.has(asset.id));
  // Historical responses without grouping metadata can be paired only if there
  // is a single recording with at most one track of each type.
  const legacySingle = !groups.size && ungrouped.length === ready.length &&
    new Set(ungrouped.map((asset) => asset.media_type)).size === ungrouped.length;
  for (const asset of ready) {
    const id = localAssets.get(asset.id) || asset.recording_id || (legacySingle ? 'legacy' : asset.id);
    const group = groups.get(id) || { id, startedAt: asset.created_at };
    const kind = trackTypes[asset.media_type as keyof typeof trackTypes];
    group[kind] = asset;
    groups.set(id, group);
  }
  return [...groups.values()].sort((left, right) => (left.startedAt || '').localeCompare(right.startedAt || ''));
}
