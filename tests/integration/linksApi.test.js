"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const supertest_1 = __importDefault(require("supertest"));
const mongoose_1 = __importDefault(require("mongoose"));
const mongodb_memory_server_1 = require("mongodb-memory-server");
const app_1 = __importDefault(require("../../src/app"));
const Link_1 = require("../../src/models/Link");
const ClickEvent_1 = require("../../src/models/ClickEvent");
let mongod;
beforeAll(async () => {
    mongod = await mongodb_memory_server_1.MongoMemoryServer.create();
    await mongoose_1.default.connect(mongod.getUri());
});
afterAll(async () => {
    await mongoose_1.default.disconnect();
    await mongod.stop();
});
beforeEach(async () => {
    await Link_1.Link.deleteMany({});
    await ClickEvent_1.ClickEvent.deleteMany({});
});
describe('links API', () => {
    it('POST /api/links creates a short link', async () => {
        const res = await (0, supertest_1.default)(app_1.default)
            .post('/api/links')
            .send({ longUrl: 'https://example.com/page' });
        expect(res.status).toBe(201);
        expect(res.body.shortCode).toMatch(/^[a-z0-9]{6,7}$/);
        expect(res.body.longUrl).toBe('https://example.com/page');
        expect(res.body.clicks).toBe(0);
    });
    it('GET /:shortCode redirects and records click', async () => {
        const { body } = await (0, supertest_1.default)(app_1.default)
            .post('/api/links')
            .send({ longUrl: 'https://example.com' });
        const short = body.shortCode;
        const r1 = await (0, supertest_1.default)(app_1.default).get(`/${short}`).set('User-Agent', 'jest');
        expect(r1.status).toBe(302);
        expect(r1.headers.location).toBe('https://example.com');
        // details should show clicks = 1
        const det = await (0, supertest_1.default)(app_1.default).get(`/api/links/${short}`);
        expect(det.status).toBe(200);
        expect(det.body.clicks).toBe(1);
    });
    it('GET /api/links/:shortCode/analytics returns a series', async () => {
        const { body } = await (0, supertest_1.default)(app_1.default)
            .post('/api/links')
            .send({ longUrl: 'https://example.com/a' });
        const short = body.shortCode;
        // two clicks
        await (0, supertest_1.default)(app_1.default).get(`/${short}`).set('User-Agent', 'jest');
        await (0, supertest_1.default)(app_1.default).get(`/${short}`).set('User-Agent', 'jest');
        const res = await (0, supertest_1.default)(app_1.default).get(`/api/links/${short}/analytics?range=7d`);
        expect(res.status).toBe(200);
        expect(res.body.shortCode).toBe(short);
        expect(Array.isArray(res.body.series)).toBe(true);
        // total count across series should be >= 2
        const total = res.body.series.reduce((acc, d) => acc + d.count, 0);
        expect(total).toBeGreaterThanOrEqual(2);
    });
    it('DELETE /api/links/:shortCode removes link and events', async () => {
        const { body } = await (0, supertest_1.default)(app_1.default)
            .post('/api/links')
            .send({ longUrl: 'https://example.com/a' });
        const short = body.shortCode;
        await (0, supertest_1.default)(app_1.default).get(`/${short}`);
        await (0, supertest_1.default)(app_1.default).get(`/${short}`);
        const del = await (0, supertest_1.default)(app_1.default).delete(`/api/links/${short}`);
        expect(del.status).toBe(204);
        const det = await (0, supertest_1.default)(app_1.default).get(`/api/links/${short}`);
        expect(det.status).toBe(404);
    });
});
