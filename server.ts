import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { handler as netlifySecureApiHandler } from './netlify/functions/secure-api.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SAFE_ACTION_URL_RE = /^[a-z0-9-]+\.html(\?[a-zA-Z0-9_=&%-]+)?(#[a-zA-Z0-9_-]+)?$/;

function sanitizeServerText(str: unknown, maxLen = 600): string {
  return String(str == null ? '' : str)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function sanitizeServerActionUrl(url: unknown): string {
  const clean = String(url || '').trim();
  if (!SAFE_ACTION_URL_RE.test(clean)) return '';
  if (clean.toLowerCase().startsWith('admin.html')) return '';
  return clean;
}

export async function handleGeminiAssistantRequest(body: Record<string, unknown>) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Please check your API key in Settings > Secrets.'
    ) as Error & { statusCode?: number; code?: string };
    err.statusCode = 400;
    err.code = 'API_KEY_MISSING';
    throw err;
  }

  const query = sanitizeServerText(body.query, 300);
  if (!query) {
    const err = new Error('Missing query parameter.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const role = ['owner', 'booker', 'supplier'].includes(String(body.role || '').toLowerCase())
    ? String(body.role).toLowerCase()
    : 'booker';
  const categoryId = sanitizeServerText(body.categoryId || 'general', 60);
  const gpsGlobalEnabled = body.gpsGlobalEnabled === true;
  const lang = body.lang === 'ur' ? 'ur' : 'en';
  const verifiedBaseline = (body.verifiedBaseline && typeof body.verifiedBaseline === 'object')
    ? (body.verifiedBaseline as Record<string, unknown>)
    : {};

  // Enforce Zero-Trust Security & GPS gates on the server before invoking Gemini
  if (verifiedBaseline.restricted === true) {
    return {
      intent: sanitizeServerText(verifiedBaseline.intent || 'restricted', 40),
      restricted: true,
      titleEn: sanitizeServerText(verifiedBaseline.titleEn || 'Access Restricted', 120),
      titleUr: sanitizeServerText(verifiedBaseline.titleUr || 'سیکیورٹی پابندی', 120),
      textEn: sanitizeServerText(verifiedBaseline.textEn || 'This information is restricted for your role or store scope.', 500),
      textUr: sanitizeServerText(verifiedBaseline.textUr || 'یہ معلومات آپ کے رول یا اسٹور کے دائرہ کار میں دستیاب نہیں۔', 500),
      lines: [],
      actionUrl: '',
      actionLabelEn: '',
      actionLabelUr: '',
      sourceTag: sanitizeServerText(verifiedBaseline.sourceTag || 'Security Protected', 50)
    };
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const baselineSummary = JSON.stringify({
    intent: verifiedBaseline.intent || 'general',
    titleEn: verifiedBaseline.titleEn || '',
    titleUr: verifiedBaseline.titleUr || '',
    textEn: verifiedBaseline.textEn || '',
    textUr: verifiedBaseline.textUr || '',
    lines: Array.isArray(verifiedBaseline.lines) ? verifiedBaseline.lines.slice(0, 10) : [],
    actionUrl: sanitizeServerActionUrl(verifiedBaseline.actionUrl),
  });

  const systemInstruction = [
    'You are the NH POS In-App Business Assistant for a single active store.',
    `Active Role: ${role}. Active Business Category: ${categoryId}. Preferred UI Language: ${lang}.`,
    'STRICT SECURITY RULES:',
    '1. Never disclose Super Admin information, total platform users/stores, platform revenue, Firebase/Netlify quota, database names, or source code.',
    gpsGlobalEnabled
      ? '2. GPS tracking is currently enabled by Super Admin.'
      : '2. GPS tracking is globally OFF. If asked anything about GPS or live location tracking, state that you do not have this information and advise contacting the Super Admin or Software Provider.',
    role !== 'owner'
      ? '3. The user is staff (booker or supplier). Never reveal store expenses, purchase cost prices, stock valuation, or net profit.'
      : '3. The user is the active store Owner.',
    '4. Always preserve exact rupee totals, bill counts, customer balances, and stock numbers from the Verified Store Baseline JSON below—never invent or alter financial numbers.',
    '5. Provide concise, helpful bilingual answers in both English (titleEn, textEn) and Urdu/Roman-friendly Urdu script (titleUr, textUr) in under 3 sentences.',
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `User Question: "${query}"\nVerified Store Baseline JSON: ${baselineSummary}`,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          titleEn: { type: Type.STRING, description: 'Short heading in English' },
          titleUr: { type: Type.STRING, description: 'Short heading in Urdu' },
          textEn: { type: Type.STRING, description: 'Concise answer in English preserving exact baseline figures' },
          textUr: { type: Type.STRING, description: 'Concise answer in Urdu preserving exact baseline figures' },
        },
        required: ['titleEn', 'titleUr', 'textEn', 'textUr'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim());
  const safeActionUrl = sanitizeServerActionUrl(verifiedBaseline.actionUrl);

  return {
    intent: sanitizeServerText(verifiedBaseline.intent || 'gemini_live', 40),
    restricted: false,
    titleEn: sanitizeServerText(parsed.titleEn || verifiedBaseline.titleEn || 'NH POS Live AI', 140),
    titleUr: sanitizeServerText(parsed.titleUr || verifiedBaseline.titleUr || 'این ایچ پی او ایس لائیو اے آئی', 140),
    textEn: sanitizeServerText(parsed.textEn || verifiedBaseline.textEn || '', 600),
    textUr: sanitizeServerText(parsed.textUr || verifiedBaseline.textUr || '', 600),
    lines: Array.isArray(verifiedBaseline.lines)
      ? verifiedBaseline.lines.slice(0, 12).map((l: Record<string, unknown>) => ({
          label: sanitizeServerText(l?.label, 120),
          value: sanitizeServerText(l?.value, 120),
          sub: sanitizeServerText(l?.sub, 160),
        }))
      : [],
    actionUrl: safeActionUrl,
    actionLabelEn: sanitizeServerText(verifiedBaseline.actionLabelEn || (safeActionUrl ? 'Open Screen' : ''), 60),
    actionLabelUr: sanitizeServerText(verifiedBaseline.actionLabelUr || (safeActionUrl ? 'اسکرین کھولیں' : ''), 60),
    sourceTag: 'Live Gemini AI'
  };
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '1mb' }));

  // 1. Dedicated Server-Side Gemini AI Assistant Endpoint
  app.post('/api/gemini/assistant', async (req, res) => {
    try {
      const reply = await handleGeminiAssistantRequest(req.body || {});
      res.status(200).json({ success: true, reply });
    } catch (err: unknown) {
      const e = err as { statusCode?: number; status?: number; message?: string; code?: string };
      const status = Number(e?.statusCode || e?.status) || 500;
      const msg = String(e?.message || 'Gemini API request failed.');
      res.status(status >= 400 && status < 600 ? status : 500).json({
        success: false,
        error: msg,
        code: e?.code || 'GEMINI_API_ERROR',
      });
    }
  });

  // 2. Netlify Serverless Security Handler Bridge (for local / Cloud Run parity)
  const runNetlifyBridge = async (req: express.Request, res: express.Response) => {
    try {
      const result = await netlifySecureApiHandler(
        {
          httpMethod: req.method,
          body: req.body ? JSON.stringify(req.body) : '',
          queryStringParameters: req.query || {},
        },
        {}
      );
      res
        .status(result?.statusCode || 200)
        .set(result?.headers || {})
        .send(result?.body || '{}');
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(500).json({ error: 'Serverless Bridge Error', message: e?.message || 'Unknown error' });
    }
  };

  app.all('/.netlify/functions/secure-api', runNetlifyBridge);
  app.all('/api/secure-api', runNetlifyBridge);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'mpa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use(express.static(path.join(__dirname, 'public')));
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NH POS Server running on http://0.0.0.0:${PORT}`);
  });
}

// Only start listening when executed as main entry point
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  startServer();
}
