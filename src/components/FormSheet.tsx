import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { X, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import './formSheet.css';

export function FormSheet({id, title, icon: Icon, children, actions, busy, onClose, suspended}: {
  id: string; title: string; icon: LucideIcon; children: ReactNode; actions?: ReactNode;
  busy: boolean; onClose: () => void; suspended?: boolean;
}) {
  const { t } = useTranslation();
  const sheet = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const previous = document.activeElement;
    const panel = sheet.current!;
    (panel.querySelector<HTMLElement>('[data-first]') ?? panel).focus({preventScroll:true});
    return () => { if (previous instanceof HTMLElement) previous.focus({preventScroll:true}); };
  }, []);
  return <div className="form-overlay" inert={suspended}>
    <div className="form-sheet" role="dialog" ref={sheet} tabIndex={-1}
      aria-modal="true" aria-labelledby={id} aria-busy={busy} onKeyDown={event => {
        if (event.key === 'Escape' && !busy && !suspended) onClose();
        if (event.key !== 'Tab') return;
        const fields = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
          'input:enabled,textarea:enabled,button:enabled,summary'
        )).filter(el => el.getClientRects().length);
        if (!fields.length) return event.preventDefault();
        const first = fields[0], last = fields[fields.length-1];
        if (event.shiftKey && (event.target === first || event.target === sheet.current)) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && event.target === last) {
          event.preventDefault(); first.focus();
        }
      }}>
      <header>
        <Icon size={21} aria-hidden="true" />
        <h2 id={id}>{title}</h2>
        {actions}
        <button type="button" disabled={busy} aria-label={t('actions.close')} onClick={onClose}><X size={21}/></button>
      </header>
      {children}
    </div>
  </div>;
}
