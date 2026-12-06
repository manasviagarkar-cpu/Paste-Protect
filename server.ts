import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { analyzeWithRetry } from './lib/analyze.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.use(express.json({ limit: '64kb' }));

app.post('/api/analyze', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const rawText = req.body?.text;
    if (typeof rawText !== 'string' || rawText.trim().length === 0) {
      res.status(400).json({ error: 'Please paste a message, email, or link to analyze.' });
      return;
    }

    const result = await analyzeWithRetry(rawText);
    res.json(result);
  } catch (err: unknown) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Unable to complete the scan right now. Please try again.';
    console.error('Analyze error:', err);
    res.status(502).json({ error: message });
  }
});

const distDir = path.resolve(__dirname, 'dist');
const publicDir = path.resolve(__dirname, 'public');
const useDist = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

if (useDist) {
  app.use(express.static(distDir));
  app.get('*', (_req: Request, res: Response) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.use(
    express.static(publicDir, {
      etag: false,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-store');
      },
    })
  );
  app.get('*', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.resolve(__dirname, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Paste & Protect server listening on http://0.0.0.0:${PORT}`);
});
