"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const shortCode_1 = require("../../src/services/shortCode");
test('generates lowercase, url-safe codes of default length 6', () => {
    const code = (0, shortCode_1.generateShortCode)();
    expect(code).toMatch(/^[a-z0-9]{6}$/);
});
