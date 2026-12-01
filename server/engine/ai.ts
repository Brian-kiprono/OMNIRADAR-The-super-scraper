import { GoogleGenAI, Type } from '@google/genai';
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

  if (runtime.provider === 'gemini') {
    const apiKey = cfg.geminiApiKey || cfg.aiApiKey;
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
      const response = await ai.models.generateContent({
        model: runtime.model,
        contents: userPrompt,
        config: {
          systemInstruction,
        },
      });
      return {
        ok: true,
        provider: 'gemini',
        model: runtime.model,
        text: (response.text ?? '').trim(),
      };
    } catch (err) {
      return {
        ok: false,
        provider: 'gemini',
        model: runtime.model,
        text: '',
        error: err instanceof Error ? err.message : 'Gemini API call failed.',
      };
    }
  }

  if (runtime.provider === 'anthropic') {
    try {
      const base = (cfg.aiBaseUrl || 'https://api.anthropic.com').replace(/\/$/, '');
      const res = await fetch(`${base}/v1/messages`, {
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
      return { ok: true, provider: 'anthropic', model: runtime.model, text };
    } catch (err) {
      return {
        ok: false,
        provider: 'anthropic',
        model: runtime.model,
        text: '',
        error: err instanceof Error ? err.message : 'Anthropic request failed.',
      };
    }
  }

  // OpenAI-compatible or local Ollama
  try {
    const defaultBase =
      runtime.provider === 'ollama' ? 'http://127.0.0.1:11434/v1' : 'https://api.openai.com/v1';
    const base = (cfg.aiBaseUrl || defaultBase).replace(/\/$/, '');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (cfg.aiApiKey) {
      headers.Authorization = `Bearer ${cfg.aiApiKey}`;
    }

    const res = await fetch(`${base}/chat/completions`, {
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
    return { ok: true, provider: runtime.provider, model: runtime.model, text };
  } catch (err) {
    return {
      ok: false,
      provider: runtime.provider,
      model: runtime.model,
      text: '',
      error: err instanceof Error ? err.message : 'OpenAI-compatible AI request failed.',
    };
  }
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

  if (runtime.provider === 'gemini') {
    try {
      const ai = new GoogleGenAI({
        apiKey: cfg.geminiApiKey || cfg.aiApiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const response = await ai.models.generateContent({
        model: runtime.model,
        contents: prompt,
        config: {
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
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as SuggestedRulesOutput;
      return { ok: true, provider: 'gemini', suggestion: parsed };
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
    return { ok: true, provider: res.provider, suggestion: parsed };
  } catch {
    return {
      ok: false,
      provider: res.provider,
      error: 'AI response was not valid JSON rule output.',
    };
  }
}
