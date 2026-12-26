// Digits, optionally grouped as 1,250 or 1,25,000. The last group has three digits, so that 12,50 typed
// for 12.50 is refused instead of read as 1250.
const WHOLE = /\d+|\d{1,3}(?:,\d{2,3})*,\d{3}/.source;

const RUPEES = new RegExp(`^(?:₹|rs\\.?)?\\s*(${WHOLE})(?:\\.(\\d{1,2}))?$`, 'i');
const QUANTITY = new RegExp(`^(${WHOLE})(?:\\.0+)?$`);

/**
 * Reads an amount in rupees and returns whole paise. The text is split at the point instead of multiplied
 * by 100, because 1.15 * 100 is 114.99999999999999 in floating point.
 */
export function parseRupees(text: string): number | undefined {
  const [, rupees, paise = ''] = RUPEES.exec(text.trim()) ?? [];
  if (rupees === undefined) return undefined;
  return Number(rupees.replaceAll(',', '')) * 100 + Number(paise.padEnd(2, '0'));
}

export function parseQuantity(text: string): number | undefined {
  const [, digits] = QUANTITY.exec(text.trim()) ?? [];
  return digits === undefined ? undefined : Number(digits.replaceAll(',', ''));
}
