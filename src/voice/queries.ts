import type { CustomerSummary } from '../types/ledger';

const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

export function queryLedger(text: string, summaries: CustomerSummary[], fixedId?: string | null) {
  const phrase = normalize(text);
  if (/(today|aaj|आज|આજ)/u.test(phrase) &&
      /(collect|received|aaya|aya|mila|जमा|आया|मिला|आले|वसुल|વસૂલ|આવ્યા|મળ્યા)/u.test(phrase) &&
      !/\p{N}/u.test(phrase)) return { kind: 'today' } as const;
  if (!/(balance|outstanding|baaki|baki|बाकी|बकाया|शिल्लक|બાકી)/u.test(phrase)) return null;
  const matches = summaries.filter(({ customer }) => {
    const name = normalize(customer.name);
    return name && (' ' + phrase + ' ').includes(' ' + name + ' ');
  });
  const row = matches.length === 1 ? matches[0] :
    matches.length === 0 && /^(balance|baki|baaki|बाकी|બાકી|शिल्लक)$/.test(phrase)
      ? summaries.find(s => s.customer.id === fixedId) : undefined;
  return { kind: 'balance', row } as const;
}
