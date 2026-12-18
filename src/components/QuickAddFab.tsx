import { Mic, MicOff, Plus, PlusCircle, UserPlus, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isSpeechRecognitionSupported } from '../utils/speechSupport';

interface QuickAddFabProps {
  onAddCustomer: () => void;
  onAddEntry: () => void;
  onVoiceEntry: () => void;
}

export function QuickAddFab({ onAddCustomer, onAddEntry, onVoiceEntry }: QuickAddFabProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const speechSupported = isSpeechRecognitionSupported();

  const handleAction = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-black/40"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      )}

      <div className="fixed right-4 bottom-20 z-40 flex flex-col items-end gap-2.5 sm:right-[max(1rem,calc(50%-14rem))]">
        {open && (
          <div className="flex flex-col items-end gap-2.5 pb-1">
            <button
              type="button"
              onClick={() => handleAction(onAddEntry)}
              className="flex min-h-12 items-center gap-3 rounded-2xl px-4 py-2.5 text-sm font-bold shadow-lg transition active:scale-95"
              style={{
                backgroundColor: 'var(--bg-card)',
                color: 'var(--text-main)',
                border: '1px solid var(--border-subtle)'
              }}
            >
              <span>{t('actions.addEntry')}</span>
              <span
                className="flex h-9 w-9 items-center justify-center rounded-xl text-white"
                style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-text)' }}
              >
                <PlusCircle className="h-5 w-5" aria-hidden="true" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleAction(onAddCustomer)}
              className="flex min-h-12 items-center gap-3 rounded-2xl px-4 py-2.5 text-sm font-bold shadow-lg transition active:scale-95"
              style={{
                backgroundColor: 'var(--bg-card)',
                color: 'var(--text-main)',
                border: '1px solid var(--border-subtle)'
              }}
            >
              <span>{t('actions.addCustomer')}</span>
              <span
                className="flex h-9 w-9 items-center justify-center rounded-xl"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--primary)' }}
              >
                <UserPlus className="h-5 w-5" aria-hidden="true" />
              </span>
            </button>
          </div>
        )}

        {/* Always-visible Mic button next to the floating + button */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => handleAction(onVoiceEntry)}
            aria-label={t('actions.voiceEntry')}
            aria-disabled={!speechSupported}
            title={speechSupported ? t('actions.voiceEntry') : t('voice.unsupported')}
            className={`flex h-14 items-center gap-2 rounded-full px-4 font-bold shadow-xl transition active:scale-95 ${
              speechSupported ? '' : 'opacity-60'
            }`}
            style={{
              backgroundColor: speechSupported ? '#0F766E' : 'var(--bg-card)',
              color: speechSupported ? '#FFFFFF' : 'var(--text-muted)',
              border: speechSupported ? 'none' : '1.5px solid var(--border-subtle)'
            }}
          >
            {speechSupported ? (
              <Mic className="h-6 w-6 shrink-0" strokeWidth={2.4} aria-hidden="true" />
            ) : (
              <MicOff className="h-6 w-6 shrink-0" strokeWidth={2.2} aria-hidden="true" />
            )}
            <span className="text-sm">{t('actions.voiceEntry')}</span>
          </button>

          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-expanded={open}
            aria-label={t('actions.add')}
            className="flex h-14 w-14 items-center justify-center rounded-full bg-[#F59E0B] text-[#292524] shadow-xl transition active:scale-95"
          >
            {open ? <X className="h-7 w-7" strokeWidth={2.5} /> : <Plus className="h-7 w-7" strokeWidth={2.8} />}
          </button>
        </div>
      </div>
    </>
  );
}
