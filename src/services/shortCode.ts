const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
export function generateShortCode(length = 6): string {
  let s = '';
  for (let i = 0; i < length; i++) {
    s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return s;
}
