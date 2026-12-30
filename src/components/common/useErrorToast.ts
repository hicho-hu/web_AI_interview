import { useCallback, useEffect, useRef } from 'react';
import { App, message as fallbackMessage } from 'antd';
import { errorText, showErrorToast } from '../../utils/errorToast';

export function useErrorToast(error: unknown) {
  const app = App.useApp();
  const message = typeof app.message?.error === 'function' ? app.message : fallbackMessage;
  const last = useRef('');
  useEffect(() => {
    if (!error) {
      last.current = '';
      return;
    }
    const text = errorText(error);
    if (last.current === text) return;
    last.current = text;
    showErrorToast(error, (content) => {
      void message.error({ content, key: 'application-error', duration: 4 });
    });
  }, [error, message]);
  return useCallback(() => {
    last.current = '';
  }, []);
}
