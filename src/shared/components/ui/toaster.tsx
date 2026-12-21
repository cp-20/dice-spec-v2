'use client';

import { Toast, ToastClose, ToastDescription, ToastProvider, ToastTitle, ToastViewport } from './toast';
import { closeToast, useToast } from './use-toast';

export function Toaster() {
  const notice = useToast();
  return (
    <ToastProvider>
      {notice && (
        <Toast
          key={notice.id}
          open={notice.open}
          duration={notice.duration}
          variant={notice.variant}
          onOpenChange={(open) => {
            if (!open) closeToast(notice.id);
          }}
        >
          <div className="grid min-w-0 flex-1 gap-1 overflow-y-auto wrap-anywhere">
            <ToastTitle>{notice.title}</ToastTitle>
            {notice.description && <ToastDescription>{notice.description}</ToastDescription>}
          </div>
          <ToastClose aria-label="通知を閉じる" />
        </Toast>
      )}
      <ToastViewport />
    </ToastProvider>
  );
}
