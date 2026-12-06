import { GoogleGenAI, Type } from '@google/genai';

export const MAX_INPUT_CHARS = 3000;

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = 'llama-3.3-70b-versatile';

const SYSTEM_INSTRUCTION =
  'You are a digital scam-detection assistant for Indian users. Analyze the given text for signs of phishing, fraudulent offers, fake job posts, fraudulent websites, or social-engineering attempts. For every suspicious element, quote the EXACT substring from the input (character-for-character) so it can be highlighted in the UI. Always tailor your summary, reasons, and actions specifically to the exact content, domain, sender claims, or tone of the input rather than giving generic boilerplate. Respond with ONLY valid JSON — no markdown fences, no commentary.';

const VALID_LABELS = ['Likely Safe', 'Suspicious', 'High Risk'] as const;
export type RiskLabel = (typeof VALID_LABELS)[number];

export interface FlagItem {
  text: string;
  reason: string;
}

export interface AnalysisResult {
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

function getGroqApiKey(): string {
  return (process.env.GROQ_API_KEY || '').trim();
}

function getGeminiApiKey(): string {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    ''
  ).trim();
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

function parseJsonResponse(rawOutput: string): AnalysisResult {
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

async function callGroqAnalyze(apiKey: string, inputText: string): Promise<AnalysisResult> {
  const userPrompt = [
    'Analyze this exact user-submitted text for scams, phishing, fraudulent offers, or social engineering.',
    'Return ONLY a valid JSON object matching this exact structure:',
    '{',
    '  "risk_score": <integer 0 to 100>,',
    '  "risk_label": <"Likely Safe" | "Suspicious" | "High Risk">,',
    '  "summary": "<one plain-language sentence summarizing the verdict for this specific text>",',
    '  "flags": [ { "text": "<exact character-for-character substring from input>", "reason": "<short reason>" } ],',
    '  "reasons": ["<2 to 3 specific observations grounded directly in this text>"],',
    '  "actions": ["<2 to 3 concrete next steps tailored to this specific message or URL>"],',
    '  "simple_explanation": {',
    '    "en": "<very simple non-technical explanation in English>",',
    '    "hi": "<very simple non-technical explanation in Hindi Devanagari script>",',
    '    "te": "<very simple non-technical explanation in Telugu script>"',
    '  }',
    '}',
    '',
    'Rules:',
    '- In "flags": quote exact character-for-character substrings from the input (empty array [] only if genuinely safe).',
    '- In "reasons" and "actions": mention the actual domain, claim, payment method, urgency, or lack of scam signals in this specific text.',
    '',
    'Text to analyze:',
    inputText,
  ].join('\n');

  const res = await fetch(GROQ_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_INSTRUCTION },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    let errDetail = `Groq API error (HTTP ${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      if (errBody?.error?.message) {
        errDetail = errBody.error.message;
      }
    } catch {
      // ignore JSON parse failure on error body
    }
    throw new Error(errDetail);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawOutput = data?.choices?.[0]?.message?.content ?? '';
  return parseJsonResponse(rawOutput);
}

async function callGeminiAnalyze(apiKey: string, inputText: string): Promise<AnalysisResult> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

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

  return parseJsonResponse(response.text ?? '');
}

export async function analyzeWithRetry(rawText: string): Promise<AnalysisResult> {
  const inputText = rawText.slice(0, MAX_INPUT_CHARS);
  const groqApiKey = getGroqApiKey();
  const geminiApiKey = getGeminiApiKey();

  if (!groqApiKey && !geminiApiKey) {
    throw new Error('GROQ_API_KEY is not configured on the server.');
  }

  let lastError: unknown = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      if (groqApiKey) {
        return await callGroqAnalyze(groqApiKey, inputText);
      }
      return await callGeminiAnalyze(geminiApiKey, inputText);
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
  throw new Error(message);
}
