import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { translateText } from './server/translate.ts';
import { attachWebSocketServer, verifyFirebaseIdToken, type VerifiedTokenUser } from './server/ws.ts';

const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  apiKey: string;
  projectId: string;
};

const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/wav': '.wav',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIME_EXT[file.mimetype] || '.bin';
    const name = `${Date.now()}_${crypto.randomBytes(10).toString('hex')}${ext}`;
    cb(null, name);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_EXT[file.mimetype]) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${file.mimetype}`));
    }
  },
});

interface AuthedExpressRequest extends Request {
  firebaseUser?: VerifiedTokenUser;
}

const rateBuckets = new Map<string, number[]>();
function rateLimit(prefix: string, max: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${prefix}:${ip}`;
    const now = Date.now();
    const recent = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait before trying again.' });
      return;
    }
    recent.push(now);
    rateBuckets.set(key, recent);
    next();
  };
}

async function requireFirebaseAuth(
  req: AuthedExpressRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authorization Bearer token required' });
    return;
  }
  const token = header.slice(7).trim();
  const user = await verifyFirebaseIdToken(token, firebaseConfig.apiKey);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired Firebase session token' });
    return;
  }
  req.firebaseUser = user;
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = new Set<string>([
    'https://vynexapp.github.io',
    'https://VynexApp.github.io',
    'http://localhost:3000',
    'http://localhost:5173',
  ]);
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    try {
      allowedOrigins.add(new URL(process.env.APP_URL).origin);
    } catch {
      // ignore invalid APP_URL
    }
  }

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    const turnConfigured = Boolean(process.env.TURN_SERVER_URL);
    res.json({
      status: 'ok',
      firebaseProjectId: firebaseConfig.projectId,
      translationConfigured: geminiConfigured,
      turnConfigured,
    });
  });

  app.get('/api/rtc/config', requireFirebaseAuth, (_req, res) => {
    const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    ];
    const turnUrl = process.env.TURN_SERVER_URL?.trim();
    if (turnUrl) {
      iceServers.push({
        urls: turnUrl,
        username: process.env.TURN_USERNAME?.trim() || undefined,
        credential: process.env.TURN_CREDENTIAL?.trim() || undefined,
      });
    }
    res.json({
      iceServers,
      turnConfigured: Boolean(turnUrl),
    });
  });

  app.post(
    '/api/translate',
    rateLimit('translate', 40, 60_000),
    requireFirebaseAuth,
    async (req: AuthedExpressRequest, res: Response) => {
      try {
        const { text, targetLanguageName, targetLanguageCode } = req.body as {
          text?: unknown;
          targetLanguageName?: unknown;
          targetLanguageCode?: unknown;
        };

        if (typeof text !== 'string' || typeof targetLanguageName !== 'string' || typeof targetLanguageCode !== 'string') {
          res.status(400).json({ error: 'text, targetLanguageName, and targetLanguageCode are required strings' });
          return;
        }

        const result = await translateText(text, targetLanguageName, targetLanguageCode);
        res.json(result);
      } catch (err) {
        const errorObj = err as Error & { statusCode?: number };
        const status = errorObj.statusCode || 500;
        res.status(status).json({ error: errorObj.message || 'Translation failed' });
      }
    }
  );

  app.post(
    '/api/upload',
    rateLimit('upload', 30, 60_000),
    requireFirebaseAuth,
    (req: AuthedExpressRequest, res: Response) => {
      upload.single('file')(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed' });
          return;
        }
        if (!req.file) {
          res.status(400).json({ error: 'No file provided' });
          return;
        }
        res.json({
          url: `/uploads/${req.file.filename}`,
          fileName: req.file.originalname,
          mimeType: req.file.mimetype,
          size: req.file.size,
        });
      });
    }
  );

  // Serve uploaded media safely with path confinement & nosniff header
  app.get('/uploads/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename || '');
    if (!/^[a-zA-Z0-9_.\-]+$/.test(safeName)) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, safeName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    const ext = path.extname(safeName).toLowerCase();
    if (ext === '.pdf' || ext === '.txt') {
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    }
    res.sendFile(resolved);
  });

  const httpServer = http.createServer(app);
  attachWebSocketServer(httpServer, firebaseConfig.apiKey);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = 3000;
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`VYNEX server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VYNEX server:', err);
  process.exit(1);
});
