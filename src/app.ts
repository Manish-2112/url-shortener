import express from 'express';
import path from 'path';
import rateLimit from 'express-rate-limit';
import linksRouter from './routes/links';
import { Link } from './models/Link';
import { ClickEvent } from './models/ClickEvent';

const app = express();
app.use(express.json());

// Serve the /public folder (make sure this comes AFTER app is created)
app.use(express.static(path.join(__dirname, '..', 'public')));

// Health
app.get('/health', (_req, res) => res.status(200).json({ ok: true }));

// Rate-limit only outside tests
if (process.env.NODE_ENV !== 'test' && !process.env.JEST_WORKER_ID) {
  const createLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
  });
  // Apply limiter only to POST /api/links
  app.use('/api/links', (req, res, next) => {
    if (req.method === 'POST') return createLimiter(req, res, next);
    next();
  });
}

// API routes
app.use('/api/links', linksRouter);

// Redirect route: GET /:shortCode
app.get('/:shortCode', async (req, res) => {
  const { shortCode } = req.params;
  const link = await Link.findOne({ shortCode });
  if (!link) return res.status(404).send('Not found');

  // increment clicks + record event (best-effort)
  link.clicks += 1;
  await link.save().catch(() => {});
  await ClickEvent.create({
    shortCode,
    ua: req.get('User-Agent') || '',
  }).catch(() => {});

  res.redirect(302, link.longUrl);
});

export default app;
