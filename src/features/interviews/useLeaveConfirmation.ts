import { useEffect, useRef } from 'react';
import type { Blocker } from 'react-router-dom';
import { App } from 'antd';
import { showErrorToast } from '../../utils/errorToast';

/** Query refreshes and modal context updates must not stack leave dialogs. */
export function useLeaveConfirmation(
  blocker: Blocker,
  save: () => Promise<void>,
  copy?: { title: string; content: string; okText: string; cancelText: string },
) {
  const { modal, message } = App.useApp();
  const dialog = useRef<ReturnType<typeof modal.confirm> | null>(null);
  const current = useRef({ blocker, save, copy });
  current.current = { blocker, save, copy };
  const saving = useRef(false);
  useEffect(() => {
    if (blocker.state !== 'blocked') {
      dialog.current?.destroy();
      dialog.current = null;
      return;
    }
    if (dialog.current) return;
    dialog.current = modal.confirm({
      title: '离开当前面试？',
      content: '离开当前页面将暂停面试，已记录的回答会保留。确定离开吗？',
      okText: '暂停离开',
      cancelText: '继续面试',
      ...current.current.copy,
      keyboard: false,
      onOk: async () => {
        saving.current = true;
        dialog.current?.update({ cancelButtonProps: { disabled: true } });
        try {
          await current.current.save();
          const latest = current.current.blocker;
          if (latest.state === 'blocked') latest.proceed();
        } catch (error) {
          showErrorToast(error, (content) => {
            void message.error({ content, key: 'application-error', duration: 4 });
          });
          dialog.current?.update({ cancelButtonProps: { disabled: false } });
          throw error;
        } finally {
          saving.current = false;
        }
      },
      onCancel: () => {
        const latest = current.current.blocker;
        if (!saving.current && latest.state === 'blocked') latest.reset();
      },
    });
  }, [blocker.state, modal, message]);
  useEffect(
    () => () => {
      dialog.current?.destroy();
      dialog.current = null;
    },
    [],
  );
}
