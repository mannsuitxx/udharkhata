import { authenticateBiometric, nativeAndroid } from '../utils/biometric';
import { Delete, Lock } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hashPin } from '../utils/pinHash';

interface PinLockScreenProps {
  biometric?: boolean;
  expectedPinHash: string;
  onUnlock: () => void;
}

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'BACK'];

export function PinLockScreen({ biometric, expectedPinHash, onUnlock }: PinLockScreenProps) {
  const { t } = useTranslation();
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);

  const handlePress = async (key: string) => {
    if (!key) return;
    setError(false);

    if (key === 'BACK') {
      setPin((prev) => prev.slice(0, -1));
      return;
    }

    const next = `${pin}${key}`;
    if (next.length > 4) return;
    setPin(next);

    if (next.length === 4) {
      const hashed = await hashPin(next);
      if (hashed === expectedPinHash) {
        onUnlock();
      } else {
        setError(true);
        setTimeout(() => setPin(''), 350);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-main)' }}
    >
      <div className="w-full max-w-xs text-center">
        <div
          className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl shadow-md"
          style={{ backgroundColor: '#0F766E', color: '#FFFFFF' }}
        >
          <Lock className="h-8 w-8" />
        </div>

        <h1 className="text-xl font-bold">{t('appName')}</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
          {t('pin.unlockTitle')}
        </p>

        {nativeAndroid && biometric && <button className="mt-3 min-h-12 rounded-xl border px-4 font-bold"
          onClick={async () => {
            if (await authenticateBiometric(t('tools.bio'))) onUnlock();
          }}>{t('tools.bio')}</button>}

        {/* 4 Dots */}
        <div className="my-6 flex justify-center gap-4" aria-label="PIN progress">
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < pin.length;
            return (
              <span
                key={idx}
                className="h-4 w-4 rounded-full border-2 transition"
                style={{
                  backgroundColor: filled
                    ? error
                      ? 'var(--due)'
                      : 'var(--primary)'
                    : 'transparent',
                  borderColor: error ? 'var(--due)' : 'var(--primary)'
                }}
              />
            );
          })}
        </div>

        {error && (
          <p className="mb-3 text-sm font-bold" style={{ color: 'var(--due)' }}>
            {t('pin.wrongPin')}
          </p>
        )}

        <div className="grid grid-cols-3 gap-3">
          {DIGITS.map((d, i) => {
            if (d === '') return <div key={`empty-${i}`} />;
            return (
              <button
                key={d}
                type="button"
                onClick={() => handlePress(d)}
                aria-label={d === 'BACK' ? 'Backspace' : d}
                className="flex min-h-14 items-center justify-center rounded-2xl text-2xl font-bold shadow-xs transition active:scale-95"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-main)'
                }}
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
