import { useTranslation } from 'react-i18next';

export function LedgerLogo({ size = 40 }: { size?: number }) {
  const { t } = useTranslation();
  return <img src="/icons/icon-192.png" width={size} height={size}
    className="ledger-logo" alt={t('appName')} />;
}

export function OperatorCredit() {
  return <span className="operator-credit">
    Developed and operated by <a href="https://autocept.dev/" target="_blank" rel="noopener noreferrer">autocept.dev</a>
  </span>;
}
