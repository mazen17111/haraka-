import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { GenerateStoryboardRequest, StoryboardPlan } from './src/types/motion.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables.');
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

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return {
    mimeType: match[1],
    data: match[2],
  };
}

function detectPromptLanguage(prompt: string): 'ar' | 'en' {
  const arabicChars = (prompt.match(/[\u0600-\u06FF]/g) || []).length;
  const latinChars = (prompt.match(/[A-Za-z]/g) || []).length;
  return arabicChars >= latinChars ? 'ar' : 'en';
}

function extractApiError(err: unknown): { status: number; message: string } {
  const raw = err as { status?: number; code?: number; message?: string };
  const msg = raw?.message || 'حدث خطأ غير متوقع أثناء الاتصال بخدمة الذكاء الاصطناعي.';
  const status = typeof raw?.status === 'number' ? raw.status : typeof raw?.code === 'number' ? raw.code : 500;

  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || status === 403) {
    return {
      status: 403,
      message: 'مفتاح Gemini API غير صالح أو غير مُفعل. يرجى التحقق من المفتاح في Settings > Secrets.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || status === 429) {
    return {
      status: 429,
      message: 'تم تجاوز الحد المسموح به للطلبات مؤقتاً. يرجى المحاولة بعد لحظات.',
    };
  }
  if (msg.includes('UNAVAILABLE') || status === 503) {
    return {
      status: 503,
      message: 'خوادم الذكاء الاصطناعي مشغولة حالياً، يرجى إعادة المحاولة بعد لحظات.',
    };
  }
  return { status: status >= 400 && status < 600 ? status : 500, message: msg };
}

function isTransientError(err: unknown): boolean {
  const msg = (err as { message?: string })?.message || '';
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('DEADLINE_EXCEEDED')
  );
}

async function callTextModelWithRetry(
  ai: GoogleGenAI,
  buildParams: (model: string, useThinking: boolean) => Parameters<GoogleGenAI['models']['generateContent']>[0]
) {
  const attempts: Array<{ model: string; useThinking: boolean; delayMs: number }> = [
    { model: 'gemini-4-hydrogen', useThinking: true, delayMs: 0 },
    { model: 'gemini-3.1-flash-lite', useThinking: false, delayMs: 400 },
    { model: 'gemini-4-hydrogen', useThinking: true, delayMs: 1000 },
  ];

  let lastErr: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await new Promise((r) => setTimeout(r, attempt.delayMs));
    }
    try {
      return await ai.models.generateContent(buildParams(attempt.model, attempt.useThinking));
    } catch (err) {
      lastErr = err;
      if (!isTransientError(err)) {
        throw err;
      }
    }
  }
  throw lastErr;
}

function computeSceneCount(durationSeconds: number, screenshotCount: number): number {
  let base = 4;
  if (durationSeconds <= 15) base = 4;
  else if (durationSeconds <= 28) base = 6;
  else if (durationSeconds <= 45) base = 8;
  else if (durationSeconds <= 75) base = 10;
  else if (durationSeconds <= 100) base = 12;
  else base = 14;

  // Ensure enough scenes to showcase all uploaded screenshots plus intro/outro
  return Math.max(base, screenshotCount + 2);
}

function normalizeFocusCoord(val: unknown, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  const scaled = n > 1 ? n / 100 : n;
  return Math.max(0.1, Math.min(0.9, scaled));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.post('/api/generate-storyboard', async (req: Request, res: Response) => {
    try {
      const body = req.body as GenerateStoryboardRequest;
      const {
        prompt,
        language = 'auto',
        durationSeconds = 15,
        aspectRatio = '16:9',
        logoDataUrl,
        screenshotDataUrls = [],
      } = body;

      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: 'الرجاء إدخال وصف أو برومت للفيديو.' });
        return;
      }

      const resolvedLang: 'ar' | 'en' =
        language === 'auto' ? detectPromptLanguage(prompt) : language;
      const clampedDuration = Math.max(8, Math.min(120, Math.round(durationSeconds)));
      const validScreenshots = Array.isArray(screenshotDataUrls)
        ? screenshotDataUrls.filter((s) => typeof s === 'string' && s.startsWith('data:image/')).slice(0, 6)
        : [];
      const hasLogo = Boolean(logoDataUrl);
      const screenshotCount = validScreenshots.length;
      const sceneCount = computeSceneCount(clampedDuration, screenshotCount);

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (logoDataUrl) {
        const parsedLogo = parseDataUrl(logoDataUrl);
        if (parsedLogo) {
          parts.push({
            inlineData: {
              mimeType: parsedLogo.mimeType,
              data: parsedLogo.data,
            },
          });
          parts.push({ text: 'Attached Brand LOGO.' });
        }
      }

      validScreenshots.forEach((dataUrl, index) => {
        const parsedScreen = parseDataUrl(dataUrl);
        if (parsedScreen) {
          parts.push({
            inlineData: {
              mimeType: parsedScreen.mimeType,
              data: parsedScreen.data,
            },
          });
          parts.push({
            text: `Attached Website Screenshot #${index} (use imageIndex: ${index} in website_showcase scenes to display this specific screen).`,
          });
        }
      });

      const systemPrompt = `You are a fast, precise Motion Graphics Art Director.
Create a complete, purely visual motion graphics storyboard strictly following the user's prompt.

CRITICAL RULES:
1. Follow the user's prompt STRICTLY: use the exact brand name, product/service, features, numbers, offers, and storyline requested.
2. Language of ALL visible text MUST be ${resolvedLang === 'ar' ? 'Arabic (العربية)' : 'English'}. Set "detectedLanguage" to "${resolvedLang}".
3. Total video duration MUST equal ${clampedDuration} seconds across EXACTLY ${sceneCount} scenes (each scene roughly 4-10 seconds). Aspect ratio: ${aspectRatio}.
4. Scene types:
   - "logo_intro": Opening brand & logo reveal (always Scene 1).
   - "kinetic_typography": Bold typographic hook or story step.
   - "website_showcase": Showcases one of the uploaded website screenshots (${
     screenshotCount > 0
       ? `MANDATORY: The user uploaded ${screenshotCount} website screenshots (indices 0 to ${screenshotCount - 1}). Include ${screenshotCount} "website_showcase" scenes so EVERY uploaded screenshot (imageIndex 0..${screenshotCount - 1}) is highlighted with an accurate headline & subheadline describing what is shown in that screenshot!`
       : 'Include if the prompt describes a website, app, or digital product.'
   }).
   - "feature_cards": 2 to 3 concise benefit cards ("bullets" array of 3 short strings).
   - "metric_impact": Bold numeric stat/offer ("statValue" and "statLabel").
   - "cta_outro": Strong closing call-to-action with brand lockup (always final scene).
5. "focusPoint": normalized x and y strictly between 0.0 and 1.0 (e.g. 0.5, 0.45). NEVER return values > 1.
6. Keep "headline" crisp (2-6 words), "subheadline" concise (4-10 words), and "caption" a short visual takeaway.
7. Uploaded assets: hasLogo=${hasLogo}, websiteScreenshotsCount=${screenshotCount}.`;

      parts.push({
        text: `USER PROMPT:\n${prompt.trim()}`,
      });

      const ai = getAiClient();
      const response = await callTextModelWithRetry(ai, (model, useThinking) => ({
        model,
        contents: { parts },
        config: {
          systemInstruction: systemPrompt,
          ...(useThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              brandName: { type: Type.STRING },
              tagline: { type: Type.STRING },
              detectedLanguage: { type: Type.STRING, enum: ['ar', 'en'] },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    type: {
                      type: Type.STRING,
                      enum: [
                        'logo_intro',
                        'kinetic_typography',
                        'website_showcase',
                        'feature_cards',
                        'metric_impact',
                        'cta_outro',
                      ],
                    },
                    duration: { type: Type.NUMBER },
                    headline: { type: Type.STRING },
                    subheadline: { type: Type.STRING },
                    caption: { type: Type.STRING },
                    badgeText: { type: Type.STRING },
                    bullets: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    statValue: { type: Type.STRING },
                    statLabel: { type: Type.STRING },
                    imageIndex: { type: Type.INTEGER },
                    focusPoint: {
                      type: Type.OBJECT,
                      properties: {
                        x: { type: Type.NUMBER },
                        y: { type: Type.NUMBER },
                      },
                    },
                  },
                  required: ['id', 'type', 'duration', 'headline', 'subheadline', 'caption'],
                },
              },
            },
            required: ['brandName', 'tagline', 'detectedLanguage', 'scenes'],
          },
        },
      }));

      const rawJson = (response.text ?? '').trim();
      if (!rawJson) {
        res.status(502).json({ error: 'لم يتمكن النموذج من إنشاء مشاهد الفيديو. حاول مرة أخرى.' });
        return;
      }

      const plan = JSON.parse(rawJson) as StoryboardPlan;
      plan.detectedLanguage =
        plan.detectedLanguage === 'en' || plan.detectedLanguage === 'ar' ? plan.detectedLanguage : resolvedLang;

      if (Array.isArray(plan.scenes) && plan.scenes.length > 0) {
        let showcaseAutoIdx = 0;
        const total = plan.scenes.reduce((acc, s) => acc + Math.max(1, Number(s.duration) || 3), 0);
        let running = 0;

        plan.scenes = plan.scenes.map((scene, idx) => {
          const normalizedFocus = scene.focusPoint
            ? {
                x: normalizeFocusCoord(scene.focusPoint.x, 0.5),
                y: normalizeFocusCoord(scene.focusPoint.y, 0.45),
              }
            : { x: 0.5, y: 0.45 };

          let imgIdx = scene.imageIndex;
          if (scene.type === 'website_showcase' && screenshotCount > 0) {
            if (typeof imgIdx !== 'number' || !Number.isFinite(imgIdx) || imgIdx < 0 || imgIdx >= screenshotCount) {
              imgIdx = showcaseAutoIdx % screenshotCount;
            }
            showcaseAutoIdx++;
          }

          let duration: number;
          if (idx === plan.scenes.length - 1) {
            duration = Math.max(2, Number((clampedDuration - running).toFixed(2)));
          } else {
            const rawWeight = Math.max(1, Number(scene.duration) || 3);
            duration = Math.max(2, Number(((rawWeight / total) * clampedDuration).toFixed(2)));
            running += duration;
          }

          return {
            ...scene,
            id: scene.id || `scene-${idx + 1}`,
            duration,
            imageIndex: imgIdx,
            focusPoint: normalizedFocus,
          };
        });
      }

      res.json(plan);
    } catch (err) {
      console.error('Error in /api/generate-storyboard:', err);
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Motion Graphics Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
