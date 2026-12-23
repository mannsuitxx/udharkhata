import { BarChart3, Settings, Users, Zap } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export type NavTab = 'customers' | 'rush' | 'dashboard' | 'settings';

interface BottomNavProps {
  activeTab: NavTab;
  overdueCount: number;
  onChange: (tab: NavTab) => void;
}

export function BottomNav({ activeTab, overdueCount, onChange }: BottomNavProps) {
  const { t } = useTranslation();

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
    <nav
      className="fixed right-0 bottom-0 left-0 z-30 border-t md:hidden"
      style={{
        backgroundColor: 'var(--bg-card)',
        borderColor: 'var(--border-subtle)',
        paddingBottom: 'env(safe-area-inset-bottom)'
      }}
      aria-label="Main navigation"
    >
      <div className="mx-auto grid max-w-lg grid-cols-4">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChange(item.id)}
              aria-current={active ? 'page' : undefined}
              className="relative flex min-h-16 flex-col items-center justify-center gap-0.5 px-1 py-1.5 transition active:opacity-75"
              style={{
                color: active ? 'var(--primary)' : 'var(--text-muted)'
              }}
            >
              {active && (
                <span
                  className="absolute top-0 h-1 w-12 rounded-b-full"
                  style={{ backgroundColor: 'var(--primary)' }}
                />
              )}
              <div className="relative">
                <Icon className="h-6 w-6" strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
                {item.badge !== undefined && (
                  <span
                    className="absolute -top-1.5 -right-2.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold text-white"
                    style={{ backgroundColor: 'var(--due-solid)' }}
                  >
                    {item.badge}
                  </span>
                )}
              </div>
              <span className={`max-w-full truncate text-xs sm:text-sm ${active ? 'font-extrabold' : 'font-semibold'}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
