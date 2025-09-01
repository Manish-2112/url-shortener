import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../src/app';
import { Link } from '../../src/models/Link';
import { ClickEvent } from '../../src/models/ClickEvent';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await Link.deleteMany({});
  await ClickEvent.deleteMany({});
});

describe('custom slug + list', () => {
  test('POST /api/links accepts custom shortCode', async () => {
    const res = await request(app)
      .post('/api/links')
      .send({ longUrl: 'https://openai.com', shortCode: 'openai' });
    expect(res.status).toBe(201);
    expect(res.body.shortCode).toBe('openai');
  });

  test('POST /api/links returns 409 on custom shortCode clash', async () => {
    await request(app).post('/api/links').send({ longUrl: 'https://a.com', shortCode: 'taken' });
    const res = await request(app).post('/api/links').send({ longUrl: 'https://b.com', shortCode: 'taken' });
    expect(res.status).toBe(409);
  });

  test('GET /api/links lists recent links with limit', async () => {
    await request(app).post('/api/links').send({ longUrl: 'https://a.com', shortCode: 'aaaa' });
    await request(app).post('/api/links').send({ longUrl: 'https://b.com', shortCode: 'bbbb' });
    await request(app).post('/api/links').send({ longUrl: 'https://c.com', shortCode: 'cccc' });

    const res = await request(app).get('/api/links?limit=2');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(2);
    expect(res.body[0].shortCode).toBe('cccc'); // newest first
    expect(res.body[1].shortCode).toBe('bbbb');
  });
});
