/** Trims a name and reduces every run of spaces to one. */
export function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

/**
 * Names with the same key mean the same thing: upper case, spaces and hyphens do not count. The decimal
 * point does, because Ramipril 2.5 and Ramipril 25 are different strengths.
 */
export function nameKey(name: string): string {
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{Dash_Punctuation}]+/gu, '');
}

/** A database filter for keys that contain every word of the search text, in any order. */
export function keyContains(searchText: string): { key: { $regex: string } }[] {
  return searchText
    .split(/\s+/)
    .map(nameKey)
    .filter((word) => word !== '')
    .map((word) => ({ key: { $regex: word.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&') } }));
}
