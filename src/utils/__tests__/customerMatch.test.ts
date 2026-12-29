import { describe, it, expect } from 'vitest';
import { directMatch, customerIndex, findCustomers } from '../customerMatch';

const people = [
  { id: 'a', name: 'રમેશ Patel', phone: '+91 ૯૮૭૬૫ ૪૩૨૧૦', note: 'Station road' },
  { id: 'b', name: 'Geeta Shah', phone: '09876543210' },
  { id: 'c', name: 'गीता Shah', phone: '9876543211' },
  { id: 'd', name: 'محمد', phone: '9876500123' },
  { id: 'e', name: 'Ramesh Patel', phone: '9876543210', deletedAt: 5 },
].map((c) => ({ ...c, shopId: 'test', createdAt: 1, updatedAt: 1, syncStatus: 'synced' as const }));
const index = customerIndex(people);
describe('Customer matching', () => {
  it('ranks both shared numbers but puts the matching mixed name above the other', () => {
    const hits = findCustomers(index, '', { name: 'Patel रमेश', phone: '९८७६५४३२१०' });
    expect(hits.filter((h) => h.samePhone).map((h) => h.customer.id)).toEqual(['a', 'b']);
    expect(hits[0].score).toBeGreaterThan(hits[1].score);
  });
  it('searches by mixed script, spelling, local digits, notes and other scripts', () => {
    for (const value of ['Ramesh પટેલ', 'Patel रमेश', 'રમેશ', 'station', '૯૮૭૬૫૪૩૨૧૦'])
      expect(findCustomers(index, value)[0].customer.id).toBe('a');
    expect(
      findCustomers(index, 'ગીતા Shah')
        .map((h) => h.customer.id)
        .sort(),
    ).toEqual(['b', 'c']);
    expect(findCustomers(index, 'محمد')[0].customer.id).toBe('d');
  });
  it('warns on a conflicting mobile and never returns a deleted customer', () => {
    const matches = findCustomers(index, '', { name: 'Ramesh Patel', phone: '9999999999' });
    expect(matches[0].reason).toContain('different');
    expect(matches.every((m) => m.customer.id !== 'e')).toBe(true);
  });
});

it('only offers a one-tap link for one synced number with a matching name', () => {
  const request = { name: 'Ramesh पटेल', phone: '9876543210' };
  expect(directMatch(index, request)).toBeUndefined();
  expect(directMatch(index.slice(0, 1), request)?.id).toBe('a');
  expect(directMatch(index.slice(0, 1), { ...request, name: 'Akash' })).toBeUndefined();
  expect(directMatch(index.slice(0, 1), { ...request, phone: '9999999999' })).toBeUndefined();
});
