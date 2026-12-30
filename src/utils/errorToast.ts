const recent = new Map<string, number>();
export function errorText(error: unknown): string {
  const value =
    typeof error === 'string'
      ? error
      : error && typeof error === 'object' && 'message' in error
        ? error.message
        : '';
  return typeof value === 'string' && value.trim() ? value.trim() : '操作未完成，请重试';
}
export function showErrorToast(error: unknown, display: (text: string) => void) {
  const text = errorText(error),
    now = Date.now();
  const last = recent.get(text);
  if (last !== undefined && now - last < 3500) return;
  recent.set(text, now);
  if (recent.size > 40) for (const [key, time] of recent) if (now - time > 3500) recent.delete(key);
  display(text);
}
