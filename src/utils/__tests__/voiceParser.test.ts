import { describe, expect, it } from 'vitest';
import type { Customer } from '../../types/ledger';
import { validateBackupPayload } from '../backup';
import { buildWhisperInitialPrompt, parseVoiceTranscript } from '../voiceParser';

const customers: Customer[] = [
  { id: 'c1', shopId: 'shop-1', name: 'રમેશ ભાઈ (Ramesh Bhai)', createdAt: 1, updatedAt: 1, syncStatus: 'synced' },
  { id: 'c2', shopId: 'shop-1', name: 'Geeta Ben', createdAt: 2, updatedAt: 2, syncStatus: 'synced' },
  { id: 'c3', shopId: 'shop-1', name: 'Suresh Bhai', createdAt: 3, updatedAt: 3, syncStatus: 'synced' }
];

const gujaratiAmountPhrases: Array<[number, string, string]> = [
  [100, 'સો', 'So'],
  [105, 'એકસો પાંચ', 'Ekso paanch'],
  [110, 'એકસો દસ', 'Ekso das'],
  [115, 'એકસો પંદર', 'Ekso pandar'],
  [125, 'સવાસો', 'Savaso'],
  [150, 'દોઢસો', 'Dodhso'],
  [175, 'પોણાબસો', 'Ponabaso'],
  [200, 'બસો', 'Baso'],
  [225, 'સવાબસો', 'Savabaso'],
  [250, 'અઢીસો', 'Adhiso'],
  [275, 'પોણાત્રણસો', 'Ponatranaso'],
  [300, 'ત્રણસો', 'Transo'],
  [325, 'સવાત્રણસો', 'Savatranso'],
  [350, 'સાડાત્રણસો', 'Sadatranaso'],
  [375, 'પોણાચારસો', 'Ponacharso'],
  [400, 'ચારસો', 'Charso'],
  [425, 'સવાચારસો', 'Savacharso'],
  [450, 'સાડાચારસો', 'Sadacharso'],
  [475, 'પોણાપાંચસો', 'Ponapanchso'],
  [500, 'પાંચસો', 'Panchso'],
  [525, 'સવાપાંચસો', 'Savapanchso'],
  [550, 'સાડાપાંચસો', 'Sadapanchso'],
  [575, 'પોણાછસો', 'Ponachhaso'],
  [600, 'છસો', 'Chhaso'],
  [625, 'સવાછસો', 'Savachhaso'],
  [650, 'સાડાછસો', 'Sadachhaso'],
  [675, 'પોણાસાતસો', 'Ponasatso'],
  [700, 'સાતસો', 'Satso'],
  [725, 'સવાસાતસો', 'Savasatso'],
  [750, 'સાડાસાતસો', 'Sadasatso'],
  [775, 'પોણાઆઠસો', 'Ponaathso'],
  [800, 'આઠસો', 'Aathso'],
  [825, 'સવાઆઠસો', 'Savaaathso'],
  [850, 'સાડાઆઠસો', 'Sadaaathso'],
  [875, 'પોણાનવસો', 'Ponanavso'],
  [900, 'નવસો', 'Navso'],
  [925, 'સવાંનવસો', 'Savannavso'],
  [950, 'સાડાનવસો', 'Sadanavso'],
  [975, 'પોણાહજાર', 'Ponahajar'],
  [1000, 'હજાર', 'Hajar']
];

const compoundGujaratiAmountPhrases: Array<[number, string, string]> = [
  [2500, 'અઢી હજાર', 'Adhi hajar'],
  [15500, 'સાડા પંદર હજાર', 'Sada pandar hajar'],
  [15250, 'સવા પંદર હજાર', 'Sava pandar hajar'],
  [14750, 'પોણા પંદર હજાર', 'Pona pandar hajar'],
  [350, 'સાડા ત્રણ સો', 'Sada tran so'],
  [325, 'સવા ત્રણ સો', 'Sava tran so'],
  [275, 'પોણા ત્રણ સો', 'Pona tran so'],
  [1250, 'સવા હજાર', 'Sava hajar'],
  [750, 'પોણા હજાર', 'Pona hajar'],
  [1500, 'દોઢ હજાર', 'Dodh hajar']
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

  it('parses Gujarati amount phrases and their Roman pronunciations', () => {
    for (const [amount, gujarati, pronunciation] of gujaratiAmountPhrases) {
      const gujaratiDraft = parseVoiceTranscript(`રમેશભાઈ ${gujarati} રૂપિયા`, customers);
      expect(gujaratiDraft.amount, gujarati).toBe(String(amount));
      expect(gujaratiDraft.customerId, gujarati).toBe('c1');

      const romanDraft = parseVoiceTranscript(`Ramesh bhai ${pronunciation} rupiya`, customers);
      expect(romanDraft.amount, pronunciation).toBe(String(amount));
      expect(romanDraft.customerId, pronunciation).toBe('c1');
    }
  });

  it('applies fractional prefixes before numeric amounts without treating them as customer names', () => {
    const phrases: Array<[number, string]> = [
      [225, 'રમેશભાઈ સવા ₹200.'],
      [225, 'Ramesh bhai sava ₹200'],
      [225, 'Ramesh bhai sava 200'],
      [125, 'Ramesh bhai sava 100'],
      [175, 'રમેશભાઈ પોણા 200 રૂ.'],
      [175, 'Ramesh bhai pona 200'],
      [15250, 'Ramesh bhai sava 15,000'],
      [14750, 'Ramesh bhai pona 15,000']
    ];

    for (const [amount, phrase] of phrases) {
      const draft = parseVoiceTranscript(phrase, customers);
      expect(draft.amount, phrase).toBe(String(amount));
      expect(draft.customerId, phrase).toBe('c1');
    }
  });

  it('combines Gujarati fractional prefixes with numbers and scales', () => {
    for (const [amount, gujarati, pronunciation] of compoundGujaratiAmountPhrases) {
      const gujaratiDraft = parseVoiceTranscript(`રમેશભાઈ ${gujarati} રૂપિયા`, customers);
      expect(gujaratiDraft.amount, gujarati).toBe(String(amount));
      expect(gujaratiDraft.customerId, gujarati).toBe('c1');

      const romanDraft = parseVoiceTranscript(`Ramesh bhai ${pronunciation} rupiya`, customers);
      expect(romanDraft.amount, pronunciation).toBe(String(amount));
      expect(romanDraft.customerId, pronunciation).toBe('c1');
    }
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
        customers: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Test', createdAt: 1 }],
        transactions: [
          { id: '22222222-2222-4222-8222-222222222222', customerId: '11111111-1111-4111-8111-111111111111', type: 'gave', amount: 100, date: '2026-12-18', createdAt: 1 }
        ]
      })
    ).not.toBeNull();

    expect(validateBackupPayload({ customers: 'bad' })).toBeNull();
  });
});
