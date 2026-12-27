import { X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Customer } from '../types/ledger';

interface CustomerModalProps {
  open: boolean;
  editingCustomer?: Customer | null;
  initialName?: string;
  onSave: (data: { name: string; phone?: string; note?: string }) => Promise<void>;
  onClose: () => void;
}

export function CustomerModal({
  open,
  editingCustomer,
  initialName = '',
  onSave,
  onClose
}: CustomerModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingCustomer) {
      setName(editingCustomer.name);
      setPhone(editingCustomer.phone ?? '');
      setNote(editingCustomer.note ?? '');
    } else {
      setName(initialName);
      setPhone('');
      setNote('');
    }
    setError('');
    setSaving(false);
  }, [open, editingCustomer, initialName]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(t('customers.nameRequired'));
      return;
    }
    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        phone: phone.trim() || undefined,
        note: note.trim() || undefined
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-modal-title"
    >
      <div
        className="w-full max-w-lg rounded-t-3xl p-5 shadow-2xl sm:rounded-3xl"
        style={{
          backgroundColor: 'var(--bg-card)',
          color: 'var(--text-main)'
        }}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id="customer-modal-title" className="text-xl font-bold">
            {editingCustomer ? t('customers.editCustomer') : t('actions.addCustomer')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('actions.close')}
            className="flex h-11 w-11 items-center justify-center rounded-xl"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="cust-name" className="mb-1.5 block text-sm font-bold">
              {t('customers.name')} *
            </label>
            <input
              id="cust-name"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder={t('customers.namePlaceholder')}
              className="min-h-12 w-full rounded-xl border px-3.5 text-base"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: error ? 'var(--due)' : 'var(--border-subtle)',
                color: 'var(--text-main)'
              }}
            />
            {error && (
              <p className="mt-1 text-sm font-semibold" style={{ color: 'var(--due)' }}>
                {error}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="cust-phone" className="mb-1.5 block text-sm font-bold">
              {t('customers.phone')}
            </label>
            <input
              id="cust-phone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={t('customers.phonePlaceholder')}
              className="min-h-12 w-full rounded-xl border px-3.5 text-base"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-main)'
              }}
            />
          </div>

          <div>
            <label htmlFor="cust-note" className="mb-1.5 block text-sm font-bold">
              {t('customers.note')}
            </label>
            <textarea
              id="cust-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('customers.notePlaceholder')}
              className="min-h-16 resize-y py-2 w-full rounded-xl border px-3.5 text-base"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-main)'
              }}
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-12 flex-1 rounded-xl font-semibold"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-main)' }}
            >
              {t('actions.cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-12 flex-1 rounded-xl font-bold shadow-sm transition active:scale-98 disabled:opacity-60"
              style={{
                backgroundColor: 'var(--primary)',
                color: 'var(--primary-text)'
              }}
            >
              {t('actions.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
