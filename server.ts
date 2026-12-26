import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { promises as fsPromises } from 'fs';
import { analyzePatientData, DiagnosisError } from './lib/diagnose';

// Load local environment overrides first, then fallback to .env
dotenv.config({ path: path.join(process.cwd(), '.env.local') });
dotenv.config();

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Middleware
  app.use(express.json({ limit: '64kb' }));

  // Visitor counter logic (non-blocking async writes)
  let visitorCount = 1260;
  const countFilePath = path.join(process.cwd(), 'visitor_count.txt');
  try {
    if (fs.existsSync(countFilePath)) {
      const savedCount = parseInt(fs.readFileSync(countFilePath, 'utf8'), 10);
      if (!isNaN(savedCount) && savedCount > 0) {
        visitorCount = savedCount;
      }
    }
  } catch {
    // Ignore read error
  }

  let writePending = false;
  let writeQueued = false;
  const persistVisitorCount = () => {
    if (writePending) {
      writeQueued = true;
      return;
    }
    writePending = true;
    const valueToWrite = visitorCount.toString();
    fsPromises
      .writeFile(countFilePath, valueToWrite, 'utf8')
      .catch(() => {
        // Ignore write error on read-only filesystems
      })
      .finally(() => {
        writePending = false;
        if (writeQueued) {
          writeQueued = false;
          persistVisitorCount();
        }
      });
  };

  app.get('/api/visitor-count', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ count: visitorCount });
  });

  app.post('/api/visitor-count', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    visitorCount += 1;
    persistVisitorCount();
    res.json({ count: visitorCount });
  });

  // API Route for diagnosis analysis
  app.post('/api/diagnose', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const result = await analyzePatientData(req.body?.patientData);
      res.json(result);
    } catch (error: unknown) {
      if (error instanceof DiagnosisError) {
        return res.status(error.statusCode).json({ error: error.message });
      }
      console.error('Unexpected error in /api/diagnose:', error);
      res.status(500).json({ error: 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์ ลองใหม่อีกครั้งนะจ๊ะ' });
    }
  });

  // Return 404 JSON for unknown API routes instead of serving index.html
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  // Vite Integration for development (lazy-loaded so production never loads Vite)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Production static file serving with proper HTTP caching
    const distPath = path.join(process.cwd(), 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (
            filePath.endsWith('.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer();
