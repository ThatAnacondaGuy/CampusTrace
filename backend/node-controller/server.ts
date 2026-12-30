import 'dotenv/config'; // First, so every module below sees the values from .env
import express, { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { requireRole, requireSession } from './auth/session';
import claimsRoutes from './routes/claims';
import reviewRoutes from './routes/review';
import iotRoutes from './routes/iot';
import authRoutes from './routes/auth';
import { RedactionPipeline } from './utils/redaction';

const app = express();
// Not 5000: macOS uses that port for AirPlay. Browsers reach this server through
// Vite's /api proxy, so it only needs to listen on this machine.
const PORT = Number(process.env.BACKEND_PORT) || 5050;
const HOST = process.env.HOST || '127.0.0.1';

app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ status: 'healthy', database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' });
});

app.use('/api/auth', authRoutes);
app.use('/api/claims', requireSession, claimsRoutes);
app.use('/api/review', requireSession, requireRole('SECURITY'), reviewRoutes);
app.use('/api/iot', iotRoutes);

app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) return res.status(400).json({ error: `Upload refused: ${err.message}.` });
  if (err.status && err.status < 500) return res.status(err.status).json({ error: 'Bad request.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

function listen(note = '') {
  app.listen(PORT, HOST, () => {
    console.log(`[Server] Node Controller running on http://${HOST}:${PORT}${note}`);
  }).on('error', (err: NodeJS.ErrnoException) => {
    console.error(err.code === 'EADDRINUSE'
      ? `[Server] Port ${PORT} is already in use. Set another BACKEND_PORT in .env.`
      : err);
    process.exit(1);
  });
}

// Connect to MongoDB
const mongoURI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/campustrace';

mongoose.connect(mongoURI).then(async () => {
  console.log('[Server] Successfully connected to MongoDB');
  // Boot the heavy OCR engine immediately so students don't have to wait 20 seconds.
  await RedactionPipeline.initialize();
  listen();
}).catch((error) => {
  console.error('[Server] Failed to connect to MongoDB', error);
  // Still start the server to allow fallback operations
  listen(' (Without DB Connection)');
});
