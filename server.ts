import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_INPUT_CHARS = 3000;

const SYSTEM_INSTRUCTION =
  'You are a digital scam-detection assistant for Indian users. Analyze the given text for signs of phishing, fraudulent offers, fake job posts, fraudulent websites, or social-engineering attempts. For every suspicious element, quote the EXACT substring from the input (character-for-character) so it can be highlighted in the UI. Always tailor your summary, reasons, and actions specifically to the exact content, domain, sender claims, or tone of the input rather than giving generic boilerplate. Respond with ONLY valid JSON — no markdown fences, no commentary.';

const VALID_LABELS = ['Likely Safe', 'Suspicious', 'High Risk'] as const;
type RiskLabel = (typeof VALID_LABELS)[number];

interface FlagItem {
  text: string;
  reason: string;
}

interface AnalysisResult {
  risk_score: number;
  risk_label: RiskLabel;
  summary: string;
  flags: FlagItem[];
  reasons: string[];
  actions: string[];
  simple_explanation: {
    en: string;
    hi: string;
    te: string;
  };
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function stripCodeFences(raw: string): string {
  let cleaned = raw.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return cleaned;
}

function normalizeLabel(label: unknown, score: number): RiskLabel {
  if (typeof label === 'string') {
    const found = VALID_LABELS.find((v) => v.toLowerCase() === label.trim().toLowerCase());
    if (found) return found;
  }
  if (score >= 65) return 'High Risk';
  if (score >= 30) return 'Suspicious';
  return 'Likely Safe';
}

function validateAndNormalize(parsed: Record<string, unknown>): AnalysisResult {
  const rawScore = Number(parsed.risk_score);
  const risk_score = Number.isFinite(rawScore)
    ? Math.max(0, Math.min(100, Math.round(rawScore)))
    : 50;

  const risk_label = normalizeLabel(parsed.risk_label, risk_score);

  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim().length > 0
      ? parsed.summary.trim()
      : 'Analysis completed. Review the details below carefully before taking any action.';

  const flags: FlagItem[] = Array.isArray(parsed.flags)
    ? parsed.flags
        .filter(
          (item): item is Record<string, unknown> =>
            typeof item === 'object' && item !== null
        )
        .map((item) => ({
          text: typeof item.text === 'string' ? item.text : '',
          reason: typeof item.reason === 'string' ? item.reason.trim() : '',
        }))
        .filter((item) => item.text.length > 0 && item.reason.length > 0)
    : [];

  const reasons: string[] = Array.isArray(parsed.reasons)
    ? parsed.reasons
        .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
        .map((r) => r.trim())
    : [];

  const actions: string[] = Array.isArray(parsed.actions)
    ? parsed.actions
        .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
        .map((a) => a.trim())
    : [];

  const rawSimple =
    typeof parsed.simple_explanation === 'object' && parsed.simple_explanation !== null
      ? (parsed.simple_explanation as Record<string, unknown>)
      : {};

  const en =
    typeof rawSimple.en === 'string' && rawSimple.en.trim().length > 0
      ? rawSimple.en.trim()
      : summary;
  const hi =
    typeof rawSimple.hi === 'string' && rawSimple.hi.trim().length > 0
      ? rawSimple.hi.trim()
      : en;
  const te =
    typeof rawSimple.te === 'string' && rawSimple.te.trim().length > 0
      ? rawSimple.te.trim()
      : en;

  return {
    risk_score,
    risk_label,
    summary,
    flags,
    reasons,
    actions,
    simple_explanation: { en, hi, te },
  };
}

const app = express();
app.use(express.json({ limit: '64kb' }));

async function callGeminiAnalyze(ai: GoogleGenAI, inputText: string): Promise<AnalysisResult> {
  const prompt = [
    'Analyze this exact user-submitted text for scams, phishing, fraudulent offers, or social engineering.',
    'Requirements:',
    '- In "flags": quote exact character-for-character substrings from the text that are suspicious (leave empty array [] only if genuinely safe).',
    '- In "reasons": provide 2 to 3 specific observations grounded directly in this text (mentioning the actual domain, claim, payment method, urgency, or why this specific message/URL appears safe).',
    '- In "actions": provide 2 to 3 concrete, tailored next steps specific to this message or link.',
    '',
    'Text to analyze:',
    inputText,
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: prompt,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          risk_score: {
            type: Type.INTEGER,
            description: 'Integer risk score from 0 (completely safe) to 100 (definite scam).',
          },
          risk_label: {
            type: Type.STRING,
            enum: ['Likely Safe', 'Suspicious', 'High Risk'],
            description: 'Overall verdict category.',
          },
          summary: {
            type: Type.STRING,
            description: 'One plain-language sentence summarizing the verdict for this specific text.',
          },
          flags: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                text: {
                  type: Type.STRING,
                  description: 'Exact character-for-character substring from the input text.',
                },
                reason: {
                  type: Type.STRING,
                  description: 'Short plain-language reason why this substring is suspicious.',
                },
              },
              required: ['text', 'reason'],
            },
          },
          reasons: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              '2 to 3 concise, message-specific reasons explaining why this specific input looks risky or safe.',
          },
          actions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2 to 3 concrete next steps tailored to this specific message or URL.',
          },
          simple_explanation: {
            type: Type.OBJECT,
            properties: {
              en: {
                type: Type.STRING,
                description:
                  'Very simple, non-technical explanation of the verdict and reasons in plain English.',
              },
              hi: {
                type: Type.STRING,
                description:
                  'Very simple, non-technical explanation of the verdict and reasons in simple Hindi (Devanagari script).',
              },
              te: {
                type: Type.STRING,
                description:
                  'Very simple, non-technical explanation of the verdict and reasons in simple Telugu (Telugu script).',
              },
            },
            required: ['en', 'hi', 'te'],
          },
        },
        required: [
          'risk_score',
          'risk_label',
          'summary',
          'flags',
          'reasons',
          'actions',
          'simple_explanation',
        ],
      },
    },
  });

  const rawOutput = response.text ?? '';
  if (!rawOutput.trim()) {
    throw new Error('The analysis service returned an empty response. Please try again.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripCodeFences(rawOutput));
  } catch {
    throw new Error('Received an unreadable analysis response. Please try again.');
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Received an unexpected response format. Please try again.');
  }

  return validateAndNormalize(parsed as Record<string, unknown>);
}

app.post('/api/analyze', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const rawText = req.body?.text;
    if (typeof rawText !== 'string' || rawText.trim().length === 0) {
      res.status(400).json({ error: 'Please paste a message, email, or link to analyze.' });
      return;
    }

    const inputText = rawText.slice(0, MAX_INPUT_CHARS);
    const ai = getAiClient();

    let lastError: unknown = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const result = await callGeminiAnalyze(ai, inputText);
        res.json(result);
        return;
      } catch (err: unknown) {
        lastError = err;
        console.warn(`Analyze attempt ${attempt} failed:`, err);
        if (attempt < 3) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 750));
        }
      }
    }

    const message =
      lastError instanceof Error && lastError.message
        ? lastError.message
        : 'Unable to complete the scan right now. Please try again.';
    res.status(502).json({ error: message });
  } catch (err: unknown) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Unable to complete the scan right now. Please try again.';
    console.error('Analyze error:', err);
    res.status(500).json({ error: message });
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
