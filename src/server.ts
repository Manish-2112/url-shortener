import 'dotenv/config';  // enables .env support
import app from './app';
import { connectDB } from './db';

const PORT = Number(process.env.PORT) || 3000;  // ensure number
const HOST = process.env.HOST || '0.0.0.0';     // listen on all interfaces

(async () => {
  try {
    if (process.env.MONGODB_URI) {
      await connectDB(process.env.MONGODB_URI);
      console.log('MongoDB connected');
    } else {
      console.warn('MONGODB_URI not set — running without DB (ok for /health & tests).');
    }

    app.listen(PORT, HOST, () => {
      console.log(`API on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
})();
