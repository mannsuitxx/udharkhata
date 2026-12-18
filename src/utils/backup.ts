import type { BackupPayload, Customer, Transaction } from '../types/ledger';
import { getTodayDateString } from './format';

export function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function buildCsvExport(customers: Customer[], transactions: Transaction[]): string {
  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const escapeCsv = (val: string | number | undefined): string => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows: string[] = [
    ['Customer Name', 'Phone', 'Type', 'Amount (INR)', 'Date', 'Note'].join(',')
  ];

  // Sort transactions newest first
  const sorted = [...transactions].sort((a, b) => b.date.localeCompare(a.date));
  const customersWithTx = new Set<string>();

  for (const tx of sorted) {
    const c = customerMap.get(tx.customerId);
    if (!c) continue;
    customersWithTx.add(c.id);
    rows.push(
      [
        escapeCsv(c.name),
        escapeCsv(c.phone ?? ''),
        escapeCsv(tx.type === 'gave' ? 'Gave' : 'Received'),
        escapeCsv(tx.amount),
        escapeCsv(tx.date),
        escapeCsv(tx.note ?? '')
      ].join(',')
    );
  }

  // Also include customers with no transactions yet
  for (const c of customers) {
    if (!customersWithTx.has(c.id)) {
      rows.push(
        [escapeCsv(c.name), escapeCsv(c.phone ?? ''), '', '0', '', escapeCsv(c.note ?? '')].join(
          ','
        )
      );
    }
  }

  // Prepend UTF-8 BOM so Excel opens Gujarati/Devanagari properly
  return '\uFEFF' + rows.join('\r\n');
}

export function validateBackupPayload(raw: unknown): BackupPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.customers) || !Array.isArray(obj.transactions)) return null;

  for (const c of obj.customers) {
    if (!c || typeof c !== 'object') return null;
    const item = c as Record<string, unknown>;
    if (typeof item.id !== 'string' || typeof item.name !== 'string' || !item.name.trim()) {
      return null;
    }
  }

  for (const t of obj.transactions) {
    if (!t || typeof t !== 'object') return null;
    const item = t as Record<string, unknown>;
    if (
      typeof item.id !== 'string' ||
      typeof item.customerId !== 'string' ||
      (item.type !== 'gave' && item.type !== 'received') ||
      typeof item.amount !== 'number'
    ) {
      return null;
    }
  }

  return obj as unknown as BackupPayload;
}

export function getBackupFilename(ext: 'json' | 'csv'): string {
  return `udhaar-khata-backup-${getTodayDateString()}.${ext}`;
}
