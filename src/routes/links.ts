import { Router } from 'express';
import { z } from 'zod';
import { Link } from '../models/Link';
import { ClickEvent } from '../models/ClickEvent';
import { generateShortCode } from '../services/shortCode';
import type { PipelineStage } from 'mongoose';
import { bus, channel } from '../realtime'; // 🔔 SSE pub/sub

const router = Router();

// -----------------------------
// Validation
// -----------------------------
const createLinkSchema = z.object({
  longUrl: z.string().url(),
  shortCode: z.string().regex(/^[a-z0-9-]{4,20}$/).optional(),
});

// -----------------------------
// Helpers
// -----------------------------
async function generateUniqueShortCode(len = 6, attempts = 5): Promise<string> {
  for (let i = 0; i < attempts; i++) {
    const code = generateShortCode(len);
    const exists = await Link.exists({ shortCode: code });
    if (!exists) return code;
  }
  const code = generateShortCode(len + 1);
  const exists = await Link.exists({ shortCode: code });
  if (!exists) return code;
  throw new Error('Failed to generate unique short code');
}

// -----------------------------
// LIST (keep above param routes)
// GET /api/links?limit=&skip=
// -----------------------------
router.get('/', async (req, res) => {
  const limit = Math.min(parseInt(String(req.query.limit ?? '20'), 10) || 20, 100);
  const skip = parseInt(String(req.query.skip ?? '0'), 10) || 0;
  const items = await Link.find().sort({ createdAt: -1 }).skip(skip).limit(limit).lean();
  res.json(
    items.map((x) => ({
      shortCode: x.shortCode,
      longUrl: x.longUrl,
      clicks: x.clicks,
      createdAt: x.createdAt,
    }))
  );
});

// -----------------------------
// CREATE
// POST /api/links
// -----------------------------
router.post('/', async (req, res) => {
  try {
    const parsed = createLinkSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid input' });

    const { longUrl, shortCode: custom } = parsed.data;

    if (custom) {
      const clash = await Link.exists({ shortCode: custom });
      if (clash) return res.status(409).json({ error: 'shortCode already exists' });
      const doc = await Link.create({ shortCode: custom, longUrl, clicks: 0 });
      return res
        .status(201)
        .json({ shortCode: doc.shortCode, longUrl: doc.longUrl, clicks: doc.clicks });
    }

    const generated = await generateUniqueShortCode();
    const doc = await Link.create({ shortCode: generated, longUrl, clicks: 0 });
    return res
      .status(201)
      .json({ shortCode: doc.shortCode, longUrl: doc.longUrl, clicks: doc.clicks });
  } catch (err: any) {
    if (err?.code === 11000) return res.status(409).json({ error: 'shortCode already exists' });
    console.error(err);
    return res.status(500).json({ error: 'Internal error' });
  }
});

// -----------------------------
// DETAILS (JSON)
// GET /api/links/:shortCode
// -----------------------------
router.get('/:shortCode', async (req, res) => {
  const { shortCode } = req.params;
  const link = await Link.findOne({ shortCode }).lean();
  if (!link) return res.status(404).json({ error: 'Not found' });
  res.set('Cache-Control', 'no-store');
  res.json({ shortCode: link.shortCode, longUrl: link.longUrl, clicks: link.clicks });
});

// -----------------------------
// ANALYTICS (time series)
// GET /api/links/:shortCode/analytics?range=7d
// -----------------------------
router.get('/:shortCode/analytics', async (req, res) => {
  const { shortCode } = req.params;
  const range = (req.query.range as string) || '7d';
  const days = range.endsWith('d') ? parseInt(range, 10) || 7 : 7;

  const since = new Date();
  since.setDate(since.getDate() - days);

  const pipeline: PipelineStage[] = [
    { $match: { shortCode, ts: { $gte: since } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$ts' } }, count: { $sum: 1 } } },
    { $sort: { _id: 1 as const } },
    { $project: { _id: 0, date: '$_id', count: 1 } },
  ];

  const series = await ClickEvent.aggregate(pipeline);
  res.set('Cache-Control', 'no-store');
  res.json({ shortCode: req.params.shortCode, range: `${days}d`, series });
});

// -----------------------------
// SSE STREAM (live clicks)
// GET /api/links/:shortCode/stream
// -----------------------------
router.get('/:shortCode/stream', async (req, res) => {
  const { shortCode } = req.params;

  // SSE headers
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  (res as any).flushHeaders?.();

  // Initial snapshot
  const doc = await Link.findOne({ shortCode }, { clicks: 1 }).lean();
  res.write(`data: ${JSON.stringify({ type: 'init', clicks: doc?.clicks ?? 0 })}\n\n`);

  // Listener for updates
  const onUpdate = (payload: any) => {
    res.write(`data: ${JSON.stringify({ type: 'update', ...payload })}\n\n`);
  };
  bus.on(channel(shortCode), onUpdate);

  // Keepalive (avoid proxy timeouts)
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);

  // Cleanup
  req.on('close', () => {
    clearInterval(ping);
    bus.off(channel(shortCode), onUpdate);
    res.end();
  });
});

// -----------------------------
// REDIRECT + CLICK TRACKING + BROADCAST
// GET /api/links/go/:shortCode  (choose any base you prefer)
// -----------------------------
router.get('/go/:shortCode', async (req, res) => {
  const { shortCode } = req.params;

  const updated = await Link.findOneAndUpdate(
    { shortCode },
    { $inc: { clicks: 1 } },
    { new: true }
  );

  if (!updated) return res.status(404).send('Not found');

  // Record granular click (optional but useful for analytics)
  try {
    await ClickEvent.create({
      shortCode,
      ts: new Date(),
      ua: req.get('user-agent') ?? '',
      ref: req.get('referer') ?? '',
      // ipHash: ... // add if you implement hashing
    });
  } catch (e) {
    // don't block redirect on analytics write
    console.warn('ClickEvent create failed:', (e as Error).message);
  }

  // 🔔 Notify all SSE subscribers about new count
  bus.emit(channel(shortCode), {
    clicks: updated.clicks,
    at: new Date().toISOString(),
  });

  // 302 to destination
  return res.redirect(302, updated.longUrl);
});

// -----------------------------
export default router;
