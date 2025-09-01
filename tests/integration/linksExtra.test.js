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
describe('custom slug + list', () => {
    test('POST /api/links accepts custom shortCode', async () => {
        const res = await (0, supertest_1.default)(app_1.default)
            .post('/api/links')
            .send({ longUrl: 'https://openai.com', shortCode: 'openai' });
        expect(res.status).toBe(201);
        expect(res.body.shortCode).toBe('openai');
    });
    test('POST /api/links returns 409 on custom shortCode clash', async () => {
        await (0, supertest_1.default)(app_1.default).post('/api/links').send({ longUrl: 'https://a.com', shortCode: 'taken' });
        const res = await (0, supertest_1.default)(app_1.default).post('/api/links').send({ longUrl: 'https://b.com', shortCode: 'taken' });
        expect(res.status).toBe(409);
    });
    test('GET /api/links lists recent links with limit', async () => {
        await (0, supertest_1.default)(app_1.default).post('/api/links').send({ longUrl: 'https://a.com', shortCode: 'aaaa' });
        await (0, supertest_1.default)(app_1.default).post('/api/links').send({ longUrl: 'https://b.com', shortCode: 'bbbb' });
        await (0, supertest_1.default)(app_1.default).post('/api/links').send({ longUrl: 'https://c.com', shortCode: 'cccc' });
        const res = await (0, supertest_1.default)(app_1.default).get('/api/links?limit=2');
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBe(2);
        expect(res.body[0].shortCode).toBe('cccc'); // newest first
        expect(res.body[1].shortCode).toBe('bbbb');
    });
});
