import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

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
  error: 'bg-[#361411] border-[#b84c3e] text-[#fae6e3]',
  info: 'bg-[#241910] border-[#a8823e] text-[#f5ebd6]',
  success: 'bg-[#152e21] border-[#4e8f6b] text-[#e3f5ea]',
};

const VariantIcon: React.FC<{ variant: ToastItem['variant'] }> = ({ variant }) => {
  if (variant === 'error') return <AlertTriangle className="w-4 h-4 text-[#e87c6e] shrink-0 mt-0.5" />;
  if (variant === 'success') return <CheckCircle2 className="w-4 h-4 text-[#7cd4a1] shrink-0 mt-0.5" />;
  return <Info className="w-4 h-4 text-[#ebd089] shrink-0 mt-0.5" />;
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
            initial={{ opacity: 0, x: 32, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 32, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            onClick={() => onDismiss(toast.id)}
            className={`pointer-events-auto cursor-pointer rounded-[4px] border px-3.5 py-2.5 shadow-xl flex items-start gap-2.5 ${variantStyle[toast.variant]}`}
          >
            <VariantIcon variant={toast.variant} />
            <div className="flex-1 text-xs sm:text-sm font-serif-jp font-bold leading-snug break-words">
              {toast.message}
            </div>
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                onDismiss(toast.id);
              }}
              aria-label="閉じる"
              className="opacity-70 hover:opacity-100 p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};

export default ToastContainer;
