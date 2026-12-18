import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  destructive = true,
  onConfirm,
  onCancel
}: ConfirmDialogProps) {
  const { t } = useTranslation();
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div
        className="w-full max-w-sm rounded-2xl p-5 shadow-xl"
        style={{
          backgroundColor: 'var(--bg-card)',
          color: 'var(--text-main)',
          border: '1px solid var(--border-subtle)'
        }}
      >
        <div className="mb-3 flex items-center gap-3">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
            style={{
              backgroundColor: destructive ? 'var(--due-bg)' : 'var(--bg-subtle)',
              color: destructive ? 'var(--due)' : 'var(--primary)'
            }}
          >
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 id="confirm-dialog-title" className="text-lg font-bold">
            {title}
          </h2>
        </div>

        <p className="mb-5 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {message}
        </p>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-12 flex-1 rounded-xl px-4 text-base font-semibold transition-opacity active:opacity-80"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-main)'
            }}
          >
            {t('actions.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="min-h-12 flex-1 rounded-xl px-4 text-base font-bold text-white transition-opacity active:opacity-80"
            style={{
              backgroundColor: destructive ? 'var(--due)' : 'var(--primary)',
              color: destructive ? '#FFFFFF' : 'var(--primary-text)'
            }}
          >
            {confirmLabel ?? t('actions.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
