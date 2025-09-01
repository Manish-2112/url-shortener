import { generateShortCode } from '../../src/services/shortCode';

test('generates lowercase, url-safe codes of default length 6', () => {
  const code = generateShortCode();
  expect(code).toMatch(/^[a-z0-9]{6}$/);
});
