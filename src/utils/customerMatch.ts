import ascii from 'any-ascii';
import type { Customer } from '../types/ledger';

// Keep script-independent keys separate from the original spelling shown to owners.
function words(value: string) {
  return ascii(value.normalize('NFKC').replace(/[\u200c\u200d]/g, ''))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
function phone(value = '') {
  return ascii(value.normalize('NFKC'))
    .replace(/\D/g, '')
    .replace(/^(?:0091|91|0)(?=\d{10}$)/, '');
}
function sound(s: string) {
  return s
    .replace(/sh/g, 's')
    .replace(/([kgtdpb])h/g, '$1')
    .replace(/w/g, 'v')
    .replace(/[aeiou]/g, '')
    .replace(/(.)\1+/g, '$1');
}
function nameKeys(name: string) {
  const text = words(name);
  const parts = text.split(' ');
  return {
    text,
    ordered: parts.slice().sort().join(' '),
    key: parts.map(sound).sort().join(' '),
    joined: sound(parts.join('')),
  };
}
export function customerIndex<T extends Customer>(customers: T[]) {
  return customers
    .filter((c) => !c.deletedAt)
    .map((customer) => ({
      customer,
      name: nameKeys(customer.name),
      phone: phone(customer.phone),
      note: words(customer.note || ''),
    }));
}
type Entry = ReturnType<typeof customerIndex>[number];
export function findCustomers(
  index: Entry[],
  query: string,
  request?: { name: string; phone: string },
) {
  const typed = nameKeys(query),
    target = nameKeys(request?.name || query),
    number = phone(request?.phone || query);
  const tokens = typed.text.split(' ').filter(Boolean);
  const digits = phone(query);
  return index
    .flatMap(({ customer, name, phone: mobile, note }) => {
      const samePhone = number.length === 10 && number === mobile;
      const exact = !!target.text && target.ordered === name.ordered;
      const similar =
        target.joined.length >= 3 && (target.key === name.key || target.joined === name.joined);
      const partial = target.text.length >= 3 && name.text.split(' ').includes(target.text);
      const byText =
        tokens.length > 0 &&
        tokens.every(
          (t) =>
            name.text.includes(t) ||
            note.includes(t) ||
            mobile.includes(t) ||
            (sound(t).length >= 2 && name.joined.includes(sound(t))),
        );
      if (
        query.trim() &&
        !byText &&
        !(digits.length >= 3 && mobile.includes(digits) && !/[a-z]/.test(typed.text)) &&
        !(typed.joined.length >= 3 && name.joined.includes(typed.joined)) &&
        !customer.name.toLowerCase().includes(query.trim().toLowerCase())
      )
        return [];
      const score = (samePhone ? 100 : 0) + (exact ? 60 : similar ? 40 : partial ? 15 : 0);
      const reason = [
        samePhone ? 'samePhone' : '',
        exact ? 'sameName' : similar ? 'similar' : partial ? 'partial' : '',
        !samePhone && mobile && number.length === 10 && score ? 'different' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      return [{ customer, reason, score, samePhone, nameMatch: exact || similar }];
    })
    .sort((a, b) => b.score - a.score);
}

export function directMatch(index: Entry[], request: { name: string; phone: string }) {
  const number = phone(request.phone);
  if (number.length !== 10) return;
  const candidates = index.filter((c) => c.phone === number);
  if (candidates.length !== 1) return;
  const [hit] = findCustomers(candidates, '', request);
  return hit.nameMatch && hit.customer.syncStatus === 'synced' ? hit.customer : undefined;
}
