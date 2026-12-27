import { UserPlus, UserRound, Phone, StickyNote, Check, UserRoundPen } from 'lucide-react';
import { FormSheet } from './FormSheet';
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
    if (saving) return;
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
    } catch {
      setError(t('tools.failed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormSheet title={t(editingCustomer ? 'customers.editCustomer' : 'actions.addCustomer')}
      icon={editingCustomer ? UserRoundPen : UserPlus} id="customer-modal-title" busy={saving} onClose={onClose}>
      <form onSubmit={handleSubmit} className="customer-form">
        <fieldset className="sheet-fields" disabled={saving}>
          <label>
            <span>{t('customers.name')} *</span>
            <div className="sheet-input"><UserRound size={18}/>
              <input id="cust-name" autoComplete="name" data-first required value={name}
                placeholder={t('customers.namePlaceholder')}
                onChange={e=>{setName(e.target.value);setError('');}}/>
            </div>
          </label>
          <label>
            <span>{t('customers.phone')}</span>
            <div className="sheet-input"><Phone size={18}/>
              <input id="cust-phone" type="tel" autoComplete="tel" value={phone}
                placeholder={t('customers.phonePlaceholder')} onChange={e=>setPhone(e.target.value)}/>
            </div>
          </label>
          <label>
            <span>{t('customers.note')}</span>
            <div className="sheet-input note-input"><StickyNote size={18}/>
              <textarea id="cust-note" rows={3} value={note} onChange={e=>setNote(e.target.value)}
                placeholder={t('customers.notePlaceholder')}/>
            </div>
          </label>
          {error && <p role="alert">{error}</p>}
        </fieldset>
        <div className="sheet-actions">
          <button disabled={saving} type="button" onClick={onClose}>{t('actions.cancel')}</button>
          <button className="primary-submit" type="submit" disabled={saving || !name.trim()}>
            <Check size={19}/>{t(saving ? 'transaction.rushSaving' : 'actions.save')}
          </button>
        </div>
      </form>
    </FormSheet>
  );
}
