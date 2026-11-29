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

function extractJsonPayload(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`DEADLINE_EXCEEDED: ${label} timed out after ${ms}ms`));
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callTextModelWithRetry(
  ai: GoogleGenAI,
  buildParams: (
    model: string,
    useThinking: boolean,
    abortSignal: AbortSignal
  ) => Parameters<GoogleGenAI['models']['generateContent']>[0]
) {
  const attempts: Array<{ model: string; useThinking: boolean; timeoutMs: number; delayMs: number }> = [
    { model: 'gemini-4-hydrogen', useThinking: true, timeoutMs: 14000, delayMs: 0 },
    { model: 'gemini-3.1-flash-lite', useThinking: false, timeoutMs: 14000, delayMs: 250 },
    { model: 'gemini-4-hydrogen', useThinking: true, timeoutMs: 16000, delayMs: 500 },
  ];

  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    if (attempt.delayMs > 0) {
      await new Promise((r) => setTimeout(r, attempt.delayMs));
    }
    const controller = new AbortController();
    const t0 = Date.now();
    try {
      const res = await withTimeout(
        ai.models.generateContent(buildParams(attempt.model, attempt.useThinking, controller.signal)),
        attempt.timeoutMs,
        attempt.model
      );
      console.log(`[storyboard] ${attempt.model} succeeded in ${Date.now() - t0}ms`);
      return res;
    } catch (err) {
      controller.abort();
      lastErr = err;
      console.warn(
        `[storyboard] attempt ${i + 1} (${attempt.model}) failed in ${Date.now() - t0}ms:`,
        err instanceof Error ? err.message : String(err)
      );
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
        externalVideos = [],
      } = body;

      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: 'الرجاء إدخال وصف أو برومت للفيديو.' });
        return;
      }

      const resolvedLang: 'ar' | 'en' =
        language === 'auto' ? detectPromptLanguage(prompt) : language;
      const clampedDuration = Math.max(8, Math.min(120, Math.round(durationSeconds)));
      const validScreenshots = Array.isArray(screenshotDataUrls)
        ? screenshotDataUrls.filter((s) => typeof s === 'string' && s.startsWith('data:image/')).slice(0, 12)
        : [];
      const validVideos = Array.isArray(externalVideos)
        ? externalVideos
            .filter((v) => v && typeof v.duration === 'number')
            .slice(0, 4)
            .map((v) => ({
              ...v,
              role: v.role === 'main' ? ('main' as const) : ('embedded' as const),
            }))
        : [];
      const hasLogo = Boolean(logoDataUrl);
      const screenshotCount = validScreenshots.length;
      const videoCount = validVideos.length;
      const mainVideoIndex = validVideos.findIndex((v) => v.role === 'main');
      const hasMainVideo = mainVideoIndex !== -1;
      const sceneCount = computeSceneCount(clampedDuration, screenshotCount + videoCount);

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

      validScreenshots.slice(0, 8).forEach((dataUrl, index) => {
        const parsedScreen = parseDataUrl(dataUrl);
        if (parsedScreen) {
          parts.push({
            inlineData: {
              mimeType: parsedScreen.mimeType,
              data: parsedScreen.data,
            },
          });
          parts.push({
            text: `Attached Image #${index} (use imageIndex: ${index} in website_showcase scenes to display this specific photo/screen).`,
          });
        }
      });
      if (validScreenshots.length > 8) {
        parts.push({
          text: `Additional uploaded images #8 to #${validScreenshots.length - 1} are also available. Include website_showcase scenes for imageIndex 0..${validScreenshots.length - 1}.`,
        });
      }

      validVideos.forEach((vid, index) => {
        if (vid.thumbnailDataUrl) {
          const parsedThumb = parseDataUrl(vid.thumbnailDataUrl);
          if (parsedThumb) {
            parts.push({
              inlineData: {
                mimeType: parsedThumb.mimeType,
                data: parsedThumb.data,
              },
            });
          }
        }
        const roleLabel =
          vid.role === 'main'
            ? 'MAIN BASE VIDEO (the user wants this video to be the primary/main video being edited)'
            : 'EMBEDDED CLIP (the user wants this clip inserted inside the generated motion video)';
        parts.push({
          text: `Attached External Video #${index} ("${vid.name}", duration: ${vid.duration}s, role: ${roleLabel}). Use "video_clip" scenes with videoIndex: ${index} and clipStart (0 to ${Math.max(0, vid.duration - 2).toFixed(1)}).`,
        });
      });

      const videoRuleText = hasMainVideo
        ? `MANDATORY MAIN VIDEO MODE: Video #${mainVideoIndex} has role "main" (duration ${validVideos[mainVideoIndex].duration}s). Build the MAJORITY of scenes (at least 60% of scenes) as sequential "video_clip" segments using videoIndex: ${mainVideoIndex} with progressively advancing clipStart values across its duration, overlaid with crisp titles/captions matching the user prompt!${videoCount > 1 ? ' Also embed any other uploaded embedded video indices.' : ''}`
        : videoCount > 0
          ? `MANDATORY EMBEDDED CLIPS: The user uploaded ${videoCount} embedded external video(s) (indices 0 to ${videoCount - 1}). Include at least ${videoCount} "video_clip" scenes woven inside the motion video using videoIndex 0..${videoCount - 1} and clipStart within each video's duration.`
          : 'Only use when externalVideosCount > 0.';

      const systemPrompt = `You are a fast, precise Motion Graphics Art Director.
Create a complete, purely visual motion graphics storyboard strictly following the user's prompt.

CRITICAL RULES:
1. Follow the user's prompt STRICTLY: use the exact brand name, product/service, features, numbers, offers, and storyline requested.
2. Language of ALL visible text MUST be ${resolvedLang === 'ar' ? 'Arabic (العربية)' : 'English'}. Set "detectedLanguage" to "${resolvedLang}".
3. Total video duration MUST equal ${clampedDuration} seconds across EXACTLY ${sceneCount} scenes (each scene roughly 4-10 seconds). Aspect ratio: ${aspectRatio}.
4. Scene types:
   - "logo_intro": Opening brand & logo reveal (always Scene 1 unless main video starts immediately).
   - "kinetic_typography": Bold typographic hook or story step.
   - "website_showcase": Showcases one of the uploaded website screenshots (${
     screenshotCount > 0
       ? `MANDATORY: The user uploaded ${screenshotCount} website screenshots (indices 0 to ${screenshotCount - 1}). Include ${screenshotCount} "website_showcase" scenes so EVERY uploaded screenshot (imageIndex 0..${screenshotCount - 1}) is highlighted with an accurate headline & subheadline describing what is shown in that screenshot!`
       : 'Include if the prompt describes a website, app, or digital product.'
   }).
   - "video_clip": Showcases an uploaded external video clip with matching kinetic titles (${videoRuleText}).
   - "feature_cards": 2 to 3 concise benefit cards ("bullets" array of 3 short strings).
   - "metric_impact": Bold numeric stat/offer ("statValue" and "statLabel").
   - "cta_outro": Strong closing call-to-action with brand lockup (always final scene).
5. "focusPoint": normalized x and y strictly between 0.0 and 1.0 (e.g. 0.5, 0.45). NEVER return values > 1.
6. Keep "headline" crisp (2-6 words), "subheadline" concise (4-10 words), and "caption" a short visual takeaway.
7. Uploaded assets: hasLogo=${hasLogo}, websiteScreenshotsCount=${screenshotCount}, externalVideosCount=${videoCount}.`;

      parts.push({
        text: `USER PROMPT:\n${prompt.trim()}`,
      });

      const ai = getAiClient();
      const response = await callTextModelWithRetry(ai, (model, useThinking, abortSignal) => ({
        model,
        contents: { parts },
        config: {
          abortSignal,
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
                        'video_clip',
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
                    videoIndex: { type: Type.INTEGER },
                    clipStart: { type: Type.NUMBER },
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

      const rawJson = extractJsonPayload(response.text ?? '');
      if (!rawJson) {
        res.status(502).json({ error: 'لم يتمكن النموذج من إنشاء مشاهد الفيديو. حاول مرة أخرى.' });
        return;
      }

      const plan = JSON.parse(rawJson) as StoryboardPlan;
      plan.brandName = typeof plan.brandName === 'string' && plan.brandName.trim() ? plan.brandName.trim() : 'حَرَكة';
      plan.tagline = typeof plan.tagline === 'string' ? plan.tagline.trim() : '';
      plan.detectedLanguage =
        plan.detectedLanguage === 'en' || plan.detectedLanguage === 'ar' ? plan.detectedLanguage : resolvedLang;

      const allowedTypes = new Set([
        'logo_intro',
        'kinetic_typography',
        'website_showcase',
        'feature_cards',
        'metric_impact',
        'video_clip',
        'cta_outro',
      ]);

      if (!Array.isArray(plan.scenes) || plan.scenes.length === 0) {
        res.status(502).json({ error: 'لم يتم إنشاء مشاهد صالحة. يرجى تعديل البرومت والمحاولة مرة أخرى.' });
        return;
      }

      let showcaseAutoIdx = 0;
      let videoAutoIdx = 0;
      const total = plan.scenes.reduce((acc, s) => acc + Math.max(1, Number(s.duration) || 3), 0);
      let running = 0;

      plan.scenes = plan.scenes.map((scene, idx) => {
        let safeType = allowedTypes.has(scene.type) ? scene.type : 'kinetic_typography';
        if (safeType === 'video_clip' && videoCount === 0) {
          safeType = screenshotCount > 0 ? 'website_showcase' : 'kinetic_typography';
        }
        const normalizedFocus = scene.focusPoint
          ? {
              x: normalizeFocusCoord(scene.focusPoint.x, 0.5),
              y: normalizeFocusCoord(scene.focusPoint.y, 0.45),
            }
          : { x: 0.5, y: 0.45 };

        let imgIdx = scene.imageIndex;
        if (safeType === 'website_showcase' && screenshotCount > 0) {
          if (typeof imgIdx !== 'number' || !Number.isFinite(imgIdx) || imgIdx < 0 || imgIdx >= screenshotCount) {
            imgIdx = showcaseAutoIdx % screenshotCount;
          }
          showcaseAutoIdx++;
        }

        let vidIdx = scene.videoIndex;
        let clipStart = scene.clipStart;
        if (safeType === 'video_clip' && videoCount > 0) {
          if (typeof vidIdx !== 'number' || !Number.isFinite(vidIdx) || vidIdx < 0 || vidIdx >= videoCount) {
            vidIdx = videoAutoIdx % videoCount;
          }
          const maxStart = Math.max(0, (validVideos[vidIdx]?.duration ?? 10) - 2);
          clipStart = typeof clipStart === 'number' && Number.isFinite(clipStart)
            ? Math.max(0, Math.min(maxStart, clipStart))
            : 0;
          videoAutoIdx++;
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
          type: safeType,
          duration,
          headline: typeof scene.headline === 'string' ? scene.headline : plan.brandName,
          subheadline: typeof scene.subheadline === 'string' ? scene.subheadline : plan.tagline,
          caption: typeof scene.caption === 'string' ? scene.caption : '',
          bullets: Array.isArray(scene.bullets) ? scene.bullets.filter((b) => typeof b === 'string').slice(0, 3) : undefined,
          imageIndex: imgIdx,
          videoIndex: vidIdx,
          clipStart,
          focusPoint: normalizedFocus,
        };
      });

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
