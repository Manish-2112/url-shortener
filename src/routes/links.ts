import { Router } from 'express';
import { z } from 'zod';
import { Link } from '../models/Link';
import { ClickEvent } from '../models/ClickEvent';
import { generateShortCode } from '../services/shortCode';
import type { PipelineStage } from 'mongoose';

const router = Router();

// Validation
const createLinkSchema = z.object({
  longUrl: z.string().url(),
  shortCode: z.string().regex(/^[a-z0-9-]{4,20}$/).optional(),
});

// Helpers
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

// LIST (keep above param routes)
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

// CREATE (honor custom slug if provided)
router.post('/', async (req, res) => {
  try {
    const parsed = createLinkSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid input' });

    const { longUrl, shortCode: custom } = parsed.data;

    // If custom is provided: ensure not taken, then use it and return.
    if (custom) {
      const clash = await Link.exists({ shortCode: custom });
      if (clash) return res.status(409).json({ error: 'shortCode already exists' });
      const doc = await Link.create({ shortCode: custom, longUrl, clicks: 0 });
      return res
        .status(201)
        .json({ shortCode: doc.shortCode, longUrl: doc.longUrl, clicks: doc.clicks });
    }

    // Otherwise generate a unique code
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

// DETAILS
router.get('/:shortCode', async (req, res) => {
  const { shortCode } = req.params;
  const link = await Link.findOne({ shortCode }).lean();
  if (!link) return res.status(404).json({ error: 'Not found' });
  res.json({ shortCode: link.shortCode, longUrl: link.longUrl, clicks: link.clicks });
});

// ANALYTICS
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
  res.json({ shortCode: req.params.shortCode, range: `${days}d`, series });
});

// DELETE
router.delete('/:shortCode', async (req, res) => {
  const { shortCode } = req.params;
  const link = await Link.findOneAndDelete({ shortCode });
  if (!link) return res.status(404).json({ error: 'Not found' });
  await ClickEvent.deleteMany({ shortCode });
  res.status(204).send();
});

export default router;
