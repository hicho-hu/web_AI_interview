import { expect, it } from 'vitest';
import { replayGroups } from '../src/features/media/replayGroups';
import type { MediaAsset } from '../src/types/domain';
import type { SessionRecording } from '../src/features/media/recordingStore';

function track(id: string, media_type: string, recording_id?: string): MediaAsset {
  return { id, media_type, recording_id, status: 'READY', download_url: '/synthetic', content_type: 'audio/wav', duration_ms: 1000 };
}

it('续录片段分别保留各自录音、录像及字幕，包括跨设备的部分上传', () => {
  const first = 'first', second = 'second';
  const groups = replayGroups([], [track('a1', 'SESSION_AUDIO', first), track('v1', 'SESSION_VIDEO', first), track('c1', 'SESSION_CAPTIONS', first), track('a2', 'SESSION_AUDIO', second)]);
  expect(groups).toHaveLength(2);
  expect(groups[0]).toMatchObject({ audio: { id: 'a1' }, video: { id: 'v1' }, captions: { id: 'c1' } });
  expect(groups[1].audio?.id).toBe('a2');
  expect(groups[1].video).toBeUndefined();
  expect(groups[1].captions).toBeUndefined();
});

it('本地录制按已上传资产关联，旧服务的多个未知片段不会错配', () => {
  const session: SessionRecording = { id: 'local', userId: 'owner', interviewId: 'interview', mode: 'VIDEO', startedAt: '2026-12-30T01:00:00Z', durationMs: 1000, status: 'saved', audioType: 'audio/wav', uploadedAudioId: 'a1' };
  const groups = replayGroups([session], [track('a1', 'SESSION_AUDIO'), track('v2', 'SESSION_VIDEO'), track('a2', 'SESSION_AUDIO')]);
  expect(groups).toHaveLength(3);
  const local = groups.find((group) => group.id === session.id);
  expect(local?.audio?.id).toBe('a1');
  expect(local?.video).toBeUndefined();
});
