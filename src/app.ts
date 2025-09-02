import express from 'express';
import path from 'path';
import rateLimit from 'express-rate-limit';
import linksRouter from './routes/links';
import { Link } from './models/Link';
import { ClickEvent } from './models/ClickEvent';
import { bus, channel } from './realtime'; // 🔔 NEW

const app = express();
app.use(express.json());

// Recommended when behind a proxy (Render, etc.) so req.ip, redirects behave well
app.set('trust proxy', 1);

// Optional: disable caching for API responses (keeps analytics fresh)
app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) {
    res.set('Cache-Control', 'no-store');
  }
  next();
});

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

// ---------- API routes ----------
app.use('/api/links', linksRouter);

// ---------- SSE stream: GET /api/links/:shortCode/stream ----------
app.get('/api/links/:shortCode/stream', async (req, res) => {
  const { shortCode } = req.params;

  // SSE headers
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no', // ask proxies not to buffer
  });
  (res as any).flushHeaders?.(); // send headers immediately if supported

  // Send initial snapshot so UI has a value instantly
  const doc = await Link.findOne({ shortCode }, { clicks: 1 }).lean();
  res.write(`data: ${JSON.stringify({ type: 'init', clicks: doc?.clicks ?? 0 })}\n\n`);

  // When a click happens, we broadcast on this channel
  const onUpdate = (payload: any) => {
    res.write(`data: ${JSON.stringify({ type: 'update', ...payload })}\n\n`);
  };
  bus.on(channel(shortCode), onUpdate);

  // Keep the connection alive (many hosts/proxies close idle connections)
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);

  // Cleanup when client disconnects
  req.on('close', () => {
    clearInterval(ping);
    bus.off(channel(shortCode), onUpdate);
    res.end();
  });
});

// ---------- Redirect + click tracking + broadcast: GET /:shortCode ----------
app.get('/:shortCode', async (req, res) => {
  const { shortCode } = req.params;

  // Atomically increment and get the updated doc
  const updated = await Link.findOneAndUpdate(
    { shortCode },
    { $inc: { clicks: 1 } },
    { new: true }
  );

  if (!updated) return res.status(404).send('Not found');

  // Best-effort granular event (doesn't block redirect if it fails)
  ClickEvent.create({
    shortCode,
    ua: req.get('User-Agent') || '',
    ts: new Date(),
  }).catch(() => {});

  // 🔔 Broadcast new count to all SSE subscribers for this shortCode
  bus.emit(channel(shortCode), {
    clicks: updated.clicks,
    at: new Date().toISOString(),
  });

  // Redirect the user to the destination
  res.redirect(302, updated.longUrl);
});

export default app;
