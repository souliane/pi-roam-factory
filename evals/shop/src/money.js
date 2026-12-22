/** Cents as a price: 1250 is "€12.50". */
export function euros(cents) {
  return `€${(cents / 100).toFixed(2)}`;
}
