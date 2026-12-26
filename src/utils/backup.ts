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

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function validRow(item: Record<string, unknown>, ids: Set<string>) {
  if (typeof item.id !== 'string' || !uuid.test(item.id) || item.id !== item.id.toLowerCase() || ids.has(item.id.toLowerCase())) return false;
  ids.add(item.id.toLowerCase());
  return item.createdAt === undefined || (typeof item.createdAt === 'number' &&
    Number.isFinite(new Date(item.createdAt).getTime()));
}

export function validateBackupPayload(raw: unknown): BackupPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.customers) || !Array.isArray(obj.transactions)) return null;

  if (obj.version !== 2 || !obj.customers.length) return null;
  const settings = obj.settings as BackupPayload['settings'];
  if (settings !== undefined && (!settings || typeof settings !== 'object' || Array.isArray(settings) ||
    (settings.language !== undefined && !['en','gu','hi','mr'].includes(settings.language)) ||
    (settings.theme !== undefined && !['light','dark'].includes(settings.theme)) ||
    (settings.overdueDays !== undefined && (!Number.isSafeInteger(settings.overdueDays) || settings.overdueDays < 1)))) return null;
  const customers = new Set<string>();
  const transactions = new Set<string>();
  for (const c of obj.customers) {
    if (!c || typeof c !== 'object') return null;
    const item = c as Record<string, unknown>;
    const limit = item.creditLimit;
    if (limit !== undefined && (typeof limit !== 'number' || limit <= 0 || limit >= 1e10 ||
      Math.round(limit * 100) / 100 !== limit)) return null;
    const date = item.promisedOn;
    if (date !== undefined && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) return null;
    if (!validRow(item, customers) || typeof item.name !== 'string' || !item.name.trim()) {
      return null;
    }
  }

  for (const t of obj.transactions) {
    if (!t || typeof t !== 'object') return null;
    const item = t as Record<string, unknown>;
    if (
      !validRow(item, transactions) ||
      typeof item.customerId !== 'string' || !customers.has(item.customerId) ||
      typeof item.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.date) ||
      !Number.isFinite(Date.parse(item.date)) || new Date(item.date).toISOString().slice(0, 10) !== item.date ||
      (item.type !== 'gave' && item.type !== 'received') ||
      typeof item.amount !== 'number' || item.amount <= 0 || item.amount >= 1e10 ||
      Math.round(item.amount * 100) / 100 !== item.amount
    ) {
      return null;
    }
  }

  return obj as unknown as BackupPayload;
}

export function getBackupFilename(ext: 'json' | 'csv'): string {
  return `udhaar-khata-backup-${getTodayDateString()}.${ext}`;
}
