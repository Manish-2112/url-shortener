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

describe('links API', () => {
  it('POST /api/links creates a short link', async () => {
    const res = await request(app)
      .post('/api/links')
      .send({ longUrl: 'https://example.com/page' });

    expect(res.status).toBe(201);
    expect(res.body.shortCode).toMatch(/^[a-z0-9]{6,7}$/);
    expect(res.body.longUrl).toBe('https://example.com/page');
    expect(res.body.clicks).toBe(0);
  });

  it('GET /:shortCode redirects and records click', async () => {
    const { body } = await request(app)
      .post('/api/links')
      .send({ longUrl: 'https://example.com' });

    const short = body.shortCode;

    const r1 = await request(app).get(`/${short}`).set('User-Agent', 'jest');
    expect(r1.status).toBe(302);
    expect(r1.headers.location).toBe('https://example.com');

    // details should show clicks = 1
    const det = await request(app).get(`/api/links/${short}`);
    expect(det.status).toBe(200);
    expect(det.body.clicks).toBe(1);
  });

  it('GET /api/links/:shortCode/analytics returns a series', async () => {
    const { body } = await request(app)
      .post('/api/links')
      .send({ longUrl: 'https://example.com/a' });

    const short = body.shortCode;

    // two clicks
    await request(app).get(`/${short}`).set('User-Agent', 'jest');
    await request(app).get(`/${short}`).set('User-Agent', 'jest');

    const res = await request(app).get(`/api/links/${short}/analytics?range=7d`);
    expect(res.status).toBe(200);
    expect(res.body.shortCode).toBe(short);
    expect(Array.isArray(res.body.series)).toBe(true);
    // total count across series should be >= 2
    const total = res.body.series.reduce((acc: number, d: any) => acc + d.count, 0);
    expect(total).toBeGreaterThanOrEqual(2);
  });

  it('DELETE /api/links/:shortCode removes link and events', async () => {
    const { body } = await request(app)
      .post('/api/links')
      .send({ longUrl: 'https://example.com/a' });
    const short = body.shortCode;

    await request(app).get(`/${short}`);
    await request(app).get(`/${short}`);

    const del = await request(app).delete(`/api/links/${short}`);
    expect(del.status).toBe(204);

    const det = await request(app).get(`/api/links/${short}`);
    expect(det.status).toBe(404);
  });
});
