import { BarChart3, Mic, PlusCircle, Settings, UserPlus, Users, Zap } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { NavTab } from './BottomNav';
import { isSpeechRecognitionSupported } from '../utils/speechSupport';

interface SideNavProps {
  activeTab: NavTab;
  overdueCount: number;
  onChange: (tab: NavTab) => void;
  onAddCustomer: () => void;
  onAddEntry: () => void;
  onVoiceEntry: () => void;
}

export function SideNav({
  activeTab,
  overdueCount,
  onChange,
  onAddCustomer,
  onAddEntry,
  onVoiceEntry
}: SideNavProps) {
  const { t } = useTranslation();
  const speechSupported = isSpeechRecognitionSupported();

  const items: Array<{
    id: NavTab;
    label: string;
    icon: typeof Users;
    badge?: number;
  }> = [
    { id: 'customers', label: t('nav.customers'), icon: Users },
    { id: 'rush', label: t('nav.rushMode'), icon: Zap },
    {
      id: 'dashboard',
      label: t('nav.dashboard'),
      icon: BarChart3,
      badge: overdueCount > 0 ? overdueCount : undefined
    },
    { id: 'settings', label: t('nav.settings'), icon: Settings }
  ];

  return (
    <aside
      className="shop-rail hidden shrink-0 border-r md:flex md:w-24 md:flex-col md:justify-between md:py-4 lg:w-60 lg:px-3"
      style={{
        backgroundColor: 'var(--bg-card)',
        borderColor: 'var(--border-subtle)'
      }}
      aria-label="Sidebar navigation"
    >
      <nav className="flex flex-col gap-1.5 px-2 lg:px-0">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChange(item.id)}
              aria-current={active ? 'page' : undefined}
              className="relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl px-2 py-2 text-center transition lg:min-h-12 lg:flex-row lg:justify-start lg:gap-3 lg:px-3.5 lg:text-left"
              style={{
                backgroundColor: active ? 'var(--bg-subtle)' : 'transparent',
                color: active ? 'var(--primary)' : 'var(--text-main)'
              }}
            >
              <div className="relative shrink-0">
                <Icon className="h-6 w-6" strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
                {item.badge !== undefined && (
                  <span
                    className="absolute -top-1.5 -right-2.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold text-white lg:hidden"
                    style={{ backgroundColor: 'var(--due-solid)' }}
                  >
                    {item.badge}
                  </span>
                )}
              </div>
              <span className={`truncate text-xs lg:text-base ${active ? 'font-extrabold' : 'font-semibold'}`}>
                {item.label}
              </span>
              {item.badge !== undefined && (
                <span
                  className="ml-auto hidden h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-bold text-white lg:inline-flex"
                  style={{ backgroundColor: 'var(--due-solid)' }}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Quick actions in sidebar for Tablet & Desktop */}
      <div className="flex flex-col gap-2 border-t px-2 pt-4 lg:px-0" style={{ borderColor: 'var(--border-subtle)' }}>
        <button
          type="button"
          onClick={onAddEntry}
          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl px-2 text-sm font-extrabold shadow-xs transition active:scale-95 lg:justify-start lg:px-3.5 lg:text-base"
          style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-text)' }}
          aria-label={t('actions.addEntry')}
          title={t('actions.addEntry')}
        >
          <PlusCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="hidden truncate lg:inline">{t('actions.addEntry')}</span>
        </button>

        <button
          type="button"
          onClick={onVoiceEntry}
          aria-disabled={!speechSupported}
          className={`flex min-h-12 items-center justify-center gap-2 rounded-2xl px-2 text-sm font-extrabold shadow-xs transition active:scale-95 lg:justify-start lg:px-3.5 lg:text-base ${
            speechSupported ? '' : 'opacity-65'
          }`}
          style={{ backgroundColor: '#F59E0B', color: '#292524' }}
          aria-label={t('actions.voiceEntry')}
          title={t('actions.voiceEntry')}
        >
          <Mic className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="hidden truncate lg:inline">{t('actions.voiceEntry')}</span>
        </button>

        <button
          type="button"
          onClick={onAddCustomer}
          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border px-2 text-sm font-bold transition active:scale-95 lg:justify-start lg:px-3.5 lg:text-base"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-main)'
          }}
          aria-label={t('actions.addCustomer')}
          title={t('actions.addCustomer')}
        >
          <UserPlus className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="hidden truncate lg:inline">{t('actions.addCustomer')}</span>
        </button>
      </div>
    </aside>
  );
}
