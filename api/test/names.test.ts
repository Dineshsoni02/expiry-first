import { expect, test } from 'vitest';
import { keyContains, nameKey } from '../src/names.ts';

test('case, spaces and hyphens do not make a different medicine', () => {
  expect(nameKey('Vitamin B-12')).toBe(nameKey('  VITAMIN  b12 '));
  expect(nameKey('Zinc – 20 mg')).toBe(nameKey('Zinc-20mg'));
});

test('a different strength stays a different medicine', () => {
  expect(nameKey('Ramipril 2.5')).not.toBe(nameKey('Ramipril 25'));
});

test('a search text cannot smuggle in a pattern', () => {
  expect(keyContains('a.* (x')).toEqual([{ key: { $regex: 'a\\.\\*' } }, { key: { $regex: '\\(x' } }]);
});
