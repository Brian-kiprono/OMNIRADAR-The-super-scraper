import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { loadConfig } from '../config.ts';

export type ResolvedAiProvider = 'gemini' | 'openai_compatible' | 'anthropic' | 'ollama' | 'none';

export interface AiRuntimeInfo {
  configured: boolean;
  provider: ResolvedAiProvider;
  model: string;
  description: string;
}

export interface AiPromptResult {
  ok: boolean;
  provider: ResolvedAiProvider;
  model: string;
  text: string;
  error?: string;
}

export interface SuggestedRulesOutput {
  item_selector?: string;
  fields: Array<{ field: string; selector: string; attribute: string }>;
  rationale: string;
}

const AI_REQUEST_TIMEOUT_MS = 18_000;
const AI_CACHE_TTL_MS = 45_000;
const AI_CACHE_MAX_ENTRIES = 50;

const geminiClientCache = new Map<string, GoogleGenAI>();
const aiResponseCache = new Map<string, { value: unknown; expiresAt: number }>();

function getGeminiClient(apiKey: string): GoogleGenAI {
  let client = geminiClientCache.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    if (geminiClientCache.size >= 8) {
      const oldest = geminiClientCache.keys().next().value;
      if (oldest) geminiClientCache.delete(oldest);
    }
    geminiClientCache.set(apiKey, client);
  }
  return client;
}

function makeCacheKey(prefix: string, payload: string): string {
  return `${prefix}:${crypto.createHash('sha1').update(payload).digest('hex')}`;
}

function getCachedAi<T>(key: string): T | null {
  const entry = aiResponseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    aiResponseCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCachedAi(key: string, value: unknown): void {
  if (aiResponseCache.size >= AI_CACHE_MAX_ENTRIES) {
    const oldest = aiResponseCache.keys().next().value;
    if (oldest) aiResponseCache.delete(oldest);
  }
  aiResponseCache.set(key, { value, expiresAt: Date.now() + AI_CACHE_TTL_MS });
}

export function clearAiCacheForTesting(): void {
  aiResponseCache.clear();
  geminiClientCache.clear();
}

function supportsThinkingLevel(model: string): boolean {
  const lower = model.toLowerCase();
  return lower.startsWith('gemini-4') || lower.startsWith('gemini-3') || lower.startsWith('gemini-2.5');
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s.`)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = AI_REQUEST_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function isTransientStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function resolveAiRuntime(): AiRuntimeInfo {
  const cfg = loadConfig().integrations;
  const explicit = cfg.aiProvider;

  if ((explicit === 'gemini' || !explicit) && (cfg.geminiApiKey || (explicit === 'gemini' && cfg.aiApiKey))) {
    return {
      configured: true,
      provider: 'gemini',
      model: cfg.aiModel || 'gemini-4-hydrogen',
      description: 'Server-side Gemini API (@google/genai)',
    };
  }

  if (explicit === 'ollama' || (!explicit && cfg.aiBaseUrl.includes('11434'))) {
    return {
      configured: Boolean(cfg.aiBaseUrl || explicit === 'ollama'),
      provider: 'ollama',
      model: cfg.aiModel || 'llama3.2',
      description: `Local Ollama runtime (${cfg.aiBaseUrl || 'http://127.0.0.1:11434/v1'})`,
    };
  }

  if (explicit === 'anthropic' && cfg.aiApiKey) {
    return {
      configured: true,
      provider: 'anthropic',
      model: cfg.aiModel || 'claude-3-5-sonnet-latest',
      description: 'Server-side Anthropic Claude API',
    };
  }

  if ((explicit === 'openai' || explicit === 'openai_compatible') && (cfg.aiApiKey || cfg.aiBaseUrl)) {
    return {
      configured: true,
      provider: 'openai_compatible',
      model: cfg.aiModel || 'gpt-4o-mini',
      description: `OpenAI-compatible endpoint (${cfg.aiBaseUrl || 'https://api.openai.com/v1'})`,
    };
  }

  return {
    configured: false,
    provider: 'none',
    model: '',
    description:
      'No external AI API configured. Local deterministic analytics, extraction, and reporting remain active.',
  };
}

export async function generateAiText(
  systemInstruction: string,
  userPrompt: string
): Promise<AiPromptResult> {
  const runtime = resolveAiRuntime();
  const cfg = loadConfig().integrations;

  if (!runtime.configured) {
    return {
      ok: false,
      provider: 'none',
      model: '',
      text: '',
      error:
        'No server-side AI provider is configured. Set GEMINI_API_KEY (or AI_PROVIDER with AI_API_KEY / local Ollama AI_BASE_URL) in your environment to enable AI synthesis.',
    };
  }

  const cacheKey = makeCacheKey(`text:${runtime.provider}:${runtime.model}`, `${systemInstruction}\n---\n${userPrompt}`);
  const cached = getCachedAi<AiPromptResult>(cacheKey);
  if (cached) return cached;

  if (runtime.provider === 'gemini') {
    const apiKey = cfg.geminiApiKey || cfg.aiApiKey;
    const ai = getGeminiClient(apiKey);
    const geminiConfig: {
      systemInstruction: string;
      thinkingConfig?: { thinkingLevel: ThinkingLevel };
    } = { systemInstruction };
    if (supportsThinkingLevel(runtime.model)) {
      geminiConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    }

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: runtime.model,
            contents: userPrompt,
            config: geminiConfig,
          }),
          AI_REQUEST_TIMEOUT_MS,
          'Gemini request'
        );
        const result: AiPromptResult = {
          ok: true,
          provider: 'gemini',
          model: runtime.model,
          text: (response.text ?? '').trim(),
        };
        if (result.text) setCachedAi(cacheKey, result);
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gemini API call failed.';
        const retryable = attempt === 0 && /429|502|503|UNAVAILABLE|RESOURCE_EXHAUSTED/i.test(msg);
        if (retryable) {
          await sleep(400);
          continue;
        }
        return {
          ok: false,
          provider: 'gemini',
          model: runtime.model,
          text: '',
          error: msg,
        };
      }
    }
  }

  if (runtime.provider === 'anthropic') {
    const base = (cfg.aiBaseUrl || 'https://api.anthropic.com').replace(/\/$/, '');
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await fetchWithTimeout(`${base}/v1/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': cfg.aiApiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: runtime.model,
            max_tokens: 1200,
            system: systemInstruction,
            messages: [{ role: 'user', content: userPrompt }],
          }),
        });
        if (!res.ok) {
          if (attempt === 0 && isTransientStatus(res.status)) {
            await sleep(400);
            continue;
          }
          const errText = await res.text();
          return {
            ok: false,
            provider: 'anthropic',
            model: runtime.model,
            text: '',
            error: `Anthropic API HTTP ${res.status}: ${errText.slice(0, 200)}`,
          };
        }
        const json = (await res.json()) as { content?: Array<{ text?: string }> };
        const text = json.content?.map((c) => c.text || '').join('\n').trim() || '';
        const result: AiPromptResult = { ok: true, provider: 'anthropic', model: runtime.model, text };
        if (text) setCachedAi(cacheKey, result);
        return result;
      } catch (err) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        if (attempt === 0 && !isAbort) {
          await sleep(400);
          continue;
        }
        return {
          ok: false,
          provider: 'anthropic',
          model: runtime.model,
          text: '',
          error: isAbort
            ? `Anthropic request timed out after ${AI_REQUEST_TIMEOUT_MS / 1000}s.`
            : err instanceof Error
              ? err.message
              : 'Anthropic request failed.',
        };
      }
    }
  }

  // OpenAI-compatible or local Ollama
  const defaultBase =
    runtime.provider === 'ollama' ? 'http://127.0.0.1:11434/v1' : 'https://api.openai.com/v1';
  const base = (cfg.aiBaseUrl || defaultBase).replace(/\/$/, '');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (cfg.aiApiKey) {
    headers.Authorization = `Bearer ${cfg.aiApiKey}`;
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetchWithTimeout(`${base}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: runtime.model,
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: userPrompt },
          ],
        }),
      });

      if (!res.ok) {
        if (attempt === 0 && isTransientStatus(res.status)) {
          await sleep(400);
          continue;
        }
        const errText = await res.text();
        return {
          ok: false,
          provider: runtime.provider,
          model: runtime.model,
          text: '',
          error: `AI API HTTP ${res.status}: ${errText.slice(0, 200)}`,
        };
      }
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = json.choices?.[0]?.message?.content?.trim() || '';
      const result: AiPromptResult = { ok: true, provider: runtime.provider, model: runtime.model, text };
      if (text) setCachedAi(cacheKey, result);
      return result;
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (attempt === 0 && !isAbort) {
        await sleep(400);
        continue;
      }
      return {
        ok: false,
        provider: runtime.provider,
        model: runtime.model,
        text: '',
        error: isAbort
          ? `AI request timed out after ${AI_REQUEST_TIMEOUT_MS / 1000}s.`
          : err instanceof Error
            ? err.message
            : 'OpenAI-compatible AI request failed.',
      };
    }
  }

  return {
    ok: false,
    provider: runtime.provider,
    model: runtime.model,
    text: '',
    error: 'AI request failed after retry.',
  };
}

export async function suggestExtractionRulesWithAi(params: {
  url: string;
  moduleSlug: string;
  pageTitle: string;
  headings: string[];
  suggestedItemSelectors: Array<{ selector: string; count: number; sampleTitle: string }>;
  detectedPriceCandidates: Array<{ selector: string; text: string }>;
}): Promise<{ ok: boolean; suggestion?: SuggestedRulesOutput; error?: string; provider: string }> {
  const runtime = resolveAiRuntime();
  const cfg = loadConfig().integrations;

  if (!runtime.configured) {
    return {
      ok: false,
      provider: 'none',
      error:
        'No AI provider configured on server. You can still click any detected container or price candidate in the Rule Builder.',
    };
  }

  const prompt = `Suggest clean CSS extraction rules for OMNIRADAR.
Target URL: ${params.url}
Module: ${params.moduleSlug}
Page Title: ${params.pageTitle}
Headings: ${JSON.stringify(params.headings.slice(0, 6))}
Detected Repeating Containers: ${JSON.stringify(params.suggestedItemSelectors.slice(0, 5))}
Detected Price Elements: ${JSON.stringify(params.detectedPriceCandidates.slice(0, 5))}

Return JSON with optional "item_selector", array "fields" (objects with "field", "selector", "attribute" in ["text","href","src","content"]), and a 1-sentence "rationale".`;

  const cacheKey = makeCacheKey(`rules:${runtime.provider}:${runtime.model}`, prompt);
  const cached = getCachedAi<{ ok: boolean; suggestion?: SuggestedRulesOutput; error?: string; provider: string }>(
    cacheKey
  );
  if (cached) return cached;

  if (runtime.provider === 'gemini') {
    const ai = getGeminiClient(cfg.geminiApiKey || cfg.aiApiKey);
    try {
      const geminiConfig: {
        systemInstruction: string;
        responseMimeType: string;
        responseSchema: Record<string, unknown>;
        thinkingConfig?: { thinkingLevel: ThinkingLevel };
      } = {
        systemInstruction:
          'You are a web extraction architect. Only output valid CSS selectors grounded in the provided inspection summary.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            item_selector: { type: Type.STRING },
            rationale: { type: Type.STRING },
            fields: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  field: { type: Type.STRING },
                  selector: { type: Type.STRING },
                  attribute: { type: Type.STRING },
                },
              },
            },
          },
        },
      };
      if (supportsThinkingLevel(runtime.model)) {
        geminiConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }

      const response = await withTimeout(
        ai.models.generateContent({
          model: runtime.model,
          contents: prompt,
          config: geminiConfig,
        }),
        AI_REQUEST_TIMEOUT_MS,
        'Gemini rule suggestion'
      );
      const parsed = JSON.parse((response.text ?? '{}').trim()) as SuggestedRulesOutput;
      const out = { ok: true, provider: 'gemini', suggestion: parsed };
      setCachedAi(cacheKey, out);
      return out;
    } catch (err) {
      return {
        ok: false,
        provider: 'gemini',
        error: err instanceof Error ? err.message : 'AI rule suggestion failed.',
      };
    }
  }

  const res = await generateAiText(
    'You are a web extraction architect. Respond ONLY with valid JSON containing keys "item_selector" (string or empty), "fields" (array of {field, selector, attribute}), and "rationale" (string).',
    prompt
  );
  if (!res.ok) {
    return { ok: false, provider: res.provider, error: res.error };
  }
  try {
    const cleaned = res.text.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    const parsed = JSON.parse(cleaned) as SuggestedRulesOutput;
    const out = { ok: true, provider: res.provider, suggestion: parsed };
    setCachedAi(cacheKey, out);
    return out;
  } catch {
    return {
      ok: false,
      provider: res.provider,
      error: 'AI response was not valid JSON rule output.',
    };
  }
}
