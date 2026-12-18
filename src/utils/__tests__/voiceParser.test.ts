import { describe, expect, it } from 'vitest';
import type { Customer } from '../../types/ledger';
import { validateBackupPayload } from '../backup';
import { buildWhisperInitialPrompt, parseVoiceTranscript } from '../voiceParser';

const customers: Customer[] = [
  { id: 'c1', shopId: 'shop-1', name: 'રમેશ ભાઈ (Ramesh Bhai)', createdAt: 1, updatedAt: 1, syncStatus: 'synced' },
  { id: 'c2', shopId: 'shop-1', name: 'Geeta Ben', createdAt: 2, updatedAt: 2, syncStatus: 'synced' },
  { id: 'c3', shopId: 'shop-1', name: 'Suresh Bhai', createdAt: 3, updatedAt: 3, syncStatus: 'synced' }
];

describe('parseVoiceTranscript', () => {
  it('parses "Ramesh bhai bus so rupya" (200, gave, Ramesh)', () => {
    const draft = parseVoiceTranscript('Ramesh bhai bus so rupya', customers);
    expect(draft.amount).toBe('200');
    expect(draft.type).toBe('gave');
    expect(draft.customerId).toBe('c1');
  });

  it('parses bare "sau" in "Ramesh bhai sau rupya" (100, gave, Ramesh)', () => {
    const draft = parseVoiceTranscript('Ramesh bhai sau rupya', customers);
    expect(draft.amount).toBe('100');
    expect(draft.type).toBe('gave');
    expect(draft.customerId).toBe('c1');
  });

  it('parses "Suresh bhai paanch sau mila" (500, received, Suresh)', () => {
    const draft = parseVoiceTranscript('Suresh bhai paanch sau mila', customers);
    expect(draft.amount).toBe('500');
    expect(draft.type).toBe('received');
    expect(draft.customerId).toBe('c3');
  });

  it('parses "Geeta ben 1200 diya" (1200, gave, Geeta)', () => {
    const draft = parseVoiceTranscript('Geeta ben 1200 diya', customers);
    expect(draft.amount).toBe('1200');
    expect(draft.type).toBe('gave');
    expect(draft.customerId).toBe('c2');
  });

  it('parses saade pattern "Ramesh bhai saade teen sau" (350, gave, Ramesh)', () => {
    const draft = parseVoiceTranscript('Ramesh bhai saade teen sau', customers);
    expect(draft.amount).toBe('350');
    expect(draft.type).toBe('gave');
    expect(draft.customerId).toBe('c1');
  });

  it('parses Gujarati-script sample and matches transliterated customer', () => {
    const gujaratiOnlyCustomers: Customer[] = [
      { id: 'g1', shopId: 'shop-1', name: 'રમેશ ભાઈ', createdAt: 1, updatedAt: 1, syncStatus: 'synced' }
    ];
    const draft = parseVoiceTranscript('રમેશ ભાઈ પાંચસો રૂપિયા મળ્યા', gujaratiOnlyCustomers);
    expect(draft.amount).toBe('500');
    expect(draft.type).toBe('received');
    expect(draft.customerId).toBe('g1');

    // Cross-script transliteration tolerance: Roman transcript matching Gujarati-only customer
    const cross = parseVoiceTranscript('Ramesh bhai 300 rupiya', gujaratiOnlyCustomers);
    expect(cross.amount).toBe('300');
    expect(cross.customerId).toBe('g1');
  });

  it('returns top 3 close matches when several customers are similar', () => {
    const similar: Customer[] = [
      { id: 'r1', shopId: 'shop-1', name: 'Ramesh Patel', createdAt: 1, updatedAt: 1, syncStatus: 'synced' },
      { id: 'r2', shopId: 'shop-1', name: 'Ramesh Shah', createdAt: 2, updatedAt: 2, syncStatus: 'synced' },
      { id: 'r3', shopId: 'shop-1', name: 'Ramesh Kaka', createdAt: 3, updatedAt: 3, syncStatus: 'synced' }
    ];
    const draft = parseVoiceTranscript('Ramesh 500', similar);
    expect(draft.matches.length).toBeGreaterThanOrEqual(2);
    expect(draft.matches.length).toBeLessThanOrEqual(3);
  });

  it('builds a Whisper initial prompt containing customer names and sample phrases', () => {
    const prompt = buildWhisperInitialPrompt(customers);
    expect(prompt).toContain('Geeta Ben');
    expect(prompt).toContain('Ramesh bhai 500 rupees udhaar');
  });
});

describe('validateBackupPayload', () => {
  it('accepts valid backup JSON and rejects malformed objects', () => {
    expect(
      validateBackupPayload({
        version: 2,
        exportedAt: '2026-12-18T00:00:00.000Z',
        customers: [{ id: '1', name: 'Test', createdAt: 1 }],
        transactions: [
          { id: 't1', customerId: '1', type: 'gave', amount: 100, date: '2026-12-18', createdAt: 1 }
        ]
      })
    ).not.toBeNull();

    expect(validateBackupPayload({ customers: 'bad' })).toBeNull();
  });
});
