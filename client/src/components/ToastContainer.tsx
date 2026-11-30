import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';

export interface ToastItem {
  id: string;
  message: string;
  variant: 'error' | 'info' | 'success';
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

const variantStyle: Record<ToastItem['variant'], string> = {
  error: 'bg-red-950/95 border-red-500 text-red-100',
  info: 'bg-sky-950/95 border-sky-500 text-sky-100',
  success: 'bg-emerald-950/95 border-emerald-500 text-emerald-100',
};

const variantIcon: Record<ToastItem['variant'], string> = {
  error: '⚠️',
  info: 'ℹ️',
  success: '✅',
};

const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  return (
    <div
      aria-live="polite"
      className="fixed top-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-[90vw] pointer-events-none"
    >
      <AnimatePresence>
        {toasts.map(toast => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, x: 40, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            onClick={() => onDismiss(toast.id)}
            className={`pointer-events-auto cursor-pointer rounded-xl border-2 px-4 py-3 shadow-2xl backdrop-blur-sm flex items-start gap-2.5 ${variantStyle[toast.variant]}`}
          >
            <span className="text-base leading-none mt-0.5">{variantIcon[toast.variant]}</span>
            <div className="flex-1 text-xs sm:text-sm font-bold leading-snug break-words">
              {toast.message}
            </div>
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                onDismiss(toast.id);
              }}
              aria-label="閉じる"
              className="text-xs opacity-70 hover:opacity-100 px-1"
            >
              ✕
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};

export default ToastContainer;
