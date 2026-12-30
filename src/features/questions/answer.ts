export const MAX_PRACTICE_ANSWER_LENGTH = 100000;
export const PRACTICE_CLOSING_MESSAGE = '感谢您参加本次大厂真题实操，并认真完成作答。本次练习到此结束，系统将根据您的回答生成多维度复盘报告，为您后续的准备与提升提供参考。感谢您的时间与配合，祝您求职顺利。';

export function appendPracticeTranscript(current: string, transcript: string): string {
  const addition = transcript.trim();
  if (!addition) return current;
  const combined = `${current}${current && !current.endsWith('\n') ? '\n' : ''}${addition}`;
  if (combined.length > MAX_PRACTICE_ANSWER_LENGTH) throw new Error('追加后将超过 100000 字符，请先精简回答。转写内容已保留。');
  return combined;
}
