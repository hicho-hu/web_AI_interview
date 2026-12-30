import { useEffect } from 'react';
import { App } from 'antd';
import { showErrorToast } from '../../utils/errorToast';

export default function GlobalErrorToasts() {
  const { message } = App.useApp();
  useEffect(() => {
    const display = (content: string) => {
      void message.error({ content, key: 'application-error', duration: 4 });
    };
    // Unhandled failures can contain URLs, credentials or private data. Surface
    // a stable recovery message instead of SDK details or stack traces.
    const notify = () => showErrorToast('操作遇到了问题，请重试；持续失败可通过问题反馈联系平台。', display);
    let validationPending = false;
    let validationTimer: ReturnType<typeof setTimeout> | undefined;
    const invalid = (event: Event) => {
      const field = event.target;
      if (!(
        field instanceof HTMLInputElement ||
        field instanceof HTMLTextAreaElement ||
        field instanceof HTMLSelectElement
      ))
        return;
      // Keep native submission blocking, but use the same toast as other errors.
      event.preventDefault();
      if (validationPending) return;
      validationPending = true;
      field.focus();
      showErrorToast(
        field.validity.valueMissing ? '请完整填写必填信息' : '填写内容格式有误，请检查后重试',
        display,
      );
      validationTimer = setTimeout(() => {
        validationPending = false;
      }, 0);
    };
    window.addEventListener('error', notify);
    window.addEventListener('unhandledrejection', notify);
    window.addEventListener('invalid', invalid, true);
    return () => {
      window.removeEventListener('error', notify);
      window.removeEventListener('unhandledrejection', notify);
      window.removeEventListener('invalid', invalid, true);
      clearTimeout(validationTimer);
    };
  }, [message]);
  return null;
}
