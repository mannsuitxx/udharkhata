import { Delete, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hashPin } from '../utils/pinHash';

interface PinSetupModalProps {
  open: boolean;
  onSavePinHash: (pinHash: string) => Promise<void>;
  onClose: () => void;
}

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'BACK'];

export function PinSetupModal({ open, onSavePinHash, onClose }: PinSetupModalProps) {
  const { t } = useTranslation();
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [firstPin, setFirstPin] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setStep('enter');
      setFirstPin('');
      setPin('');
      setError('');
    }
  }, [open]);

  if (!open) return null;

  const handlePress = async (key: string) => {
    if (!key) return;
    setError('');

    if (key === 'BACK') {
      setPin((prev) => prev.slice(0, -1));
      return;
    }

    const next = `${pin}${key}`;
    if (next.length > 4) return;
    setPin(next);

    if (next.length === 4) {
      if (step === 'enter') {
        setFirstPin(next);
        setTimeout(() => {
          setPin('');
          setStep('confirm');
        }, 150);
      } else {
        if (next === firstPin) {
          const hashed = await hashPin(next);
          await onSavePinHash(hashed);
          onClose();
        } else {
          setError(t('settings.pinMismatch'));
          setTimeout(() => {
            setPin('');
            setFirstPin('');
            setStep('enter');
          }, 450);
        }
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-setup-title"
    >
      <div
        className="w-full max-w-sm rounded-t-3xl p-5 shadow-2xl sm:rounded-3xl"
        style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-main)' }}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 id="pin-setup-title" className="text-lg font-bold">
            {t('settings.security')}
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

        <p className="text-center text-sm font-semibold" style={{ color: 'var(--text-muted)' }}>
          {step === 'enter' ? t('settings.enterNewPin') : t('settings.confirmNewPin')}
        </p>

        <div className="my-5 flex justify-center gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <span
              key={idx}
              className="h-4 w-4 rounded-full border-2 transition"
              style={{
                backgroundColor: idx < pin.length ? 'var(--primary)' : 'transparent',
                borderColor: error ? 'var(--due)' : 'var(--primary)'
              }}
            />
          ))}
        </div>

        {error && (
          <p className="mb-3 text-center text-sm font-bold" style={{ color: 'var(--due)' }}>
            {error}
          </p>
        )}

        <div className="grid grid-cols-3 gap-2.5">
          {DIGITS.map((d, i) => {
            if (d === '') return <div key={`empty-${i}`} />;
            return (
              <button
                key={d}
                type="button"
                onClick={() => handlePress(d)}
                aria-label={d === 'BACK' ? 'Backspace' : d}
                className="flex min-h-13 items-center justify-center rounded-xl text-2xl font-bold transition active:scale-95"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-main)' }}
              >
                {d === 'BACK' ? <Delete className="h-6 w-6" /> : d}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
