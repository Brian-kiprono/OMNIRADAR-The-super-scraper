import json
from dataclasses import dataclass
import httpx
from app.config import get_settings


@dataclass
class AiRuntimeInfo:
    configured: bool
    provider: str
    model: str
    description: str


def resolve_ai_runtime() -> AiRuntimeInfo:
    s = get_settings()
    explicit = s.ai_provider.strip().lower()

    if (explicit == "gemini" or not explicit) and (s.gemini_api_key or (explicit == "gemini" and s.ai_api_key)):
        return AiRuntimeInfo(
            configured=True,
            provider="gemini",
            model=s.ai_model.strip() or "gemini-4-hydrogen",
            description="Server-side Gemini API",
        )

    if explicit == "ollama" or (not explicit and "11434" in s.ai_base_url):
        base = s.ai_base_url.strip() or "http://127.0.0.1:11434/v1"
        return AiRuntimeInfo(
            configured=True,
            provider="ollama",
            model=s.ai_model.strip() or "llama3.2",
            description=f"Local Ollama runtime ({base})",
        )

    if explicit == "anthropic" and s.ai_api_key:
        return AiRuntimeInfo(
            configured=True,
            provider="anthropic",
            model=s.ai_model.strip() or "claude-3-5-sonnet-latest",
            description="Server-side Anthropic Claude API",
        )

    if explicit in ("openai", "openai_compatible") and (s.ai_api_key or s.ai_base_url):
        base = s.ai_base_url.strip() or "https://api.openai.com/v1"
        return AiRuntimeInfo(
            configured=True,
            provider="openai_compatible",
            model=s.ai_model.strip() or "gpt-4o-mini",
            description=f"OpenAI-compatible endpoint ({base})",
        )

    return AiRuntimeInfo(
        configured=False,
        provider="none",
        model="",
        description="No external AI API configured. Local deterministic analytics, extraction, and reporting remain active.",
    )


async def generate_ai_text(system_instruction: str, user_prompt: str) -> dict:
    runtime = resolve_ai_runtime()
    s = get_settings()

    if not runtime.configured:
        return {
            "ok": False,
            "provider": "none",
            "model": "",
            "text": "",
            "error": (
                "No server-side AI provider is configured. Set GEMINI_API_KEY "
                "(or AI_PROVIDER with AI_API_KEY / local Ollama AI_BASE_URL) in your environment."
            ),
        }

    try:
        async with httpx.AsyncClient(timeout=35.0) as client:
            if runtime.provider == "gemini":
                api_key = s.gemini_api_key or s.ai_api_key
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{runtime.model}:generateContent"
                resp = await client.post(
                    url,
                    params={"key": api_key},
                    headers={"Content-Type": "application/json", "User-Agent": "aistudio-build"},
                    json={
                        "systemInstruction": {"parts": [{"text": system_instruction}]},
                        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                    },
                )
                if resp.status_code >= 400:
                    return {
                        "ok": False,
                        "provider": "gemini",
                        "model": runtime.model,
                        "text": "",
                        "error": f"Gemini HTTP {resp.status_code}: {resp.text[:200]}",
                    }
                data = resp.json()
                parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                text = "".join(p.get("text", "") for p in parts).strip()
                return {"ok": True, "provider": "gemini", "model": runtime.model, "text": text}

            if runtime.provider == "anthropic":
                base = (s.ai_base_url.strip() or "https://api.anthropic.com").rstrip("/")
                resp = await client.post(
                    f"{base}/v1/messages",
                    headers={
                        "Content-Type": "application/json",
                        "x-api-key": s.ai_api_key,
                        "anthropic-version": "2023-06-01",
                    },
                    json={
                        "model": runtime.model,
                        "max_tokens": 1200,
                        "system": system_instruction,
                        "messages": [{"role": "user", "content": user_prompt}],
                    },
                )
                if resp.status_code >= 400:
                    return {
                        "ok": False,
                        "provider": "anthropic",
                        "model": runtime.model,
                        "text": "",
                        "error": f"Anthropic HTTP {resp.status_code}: {resp.text[:200]}",
                    }
                data = resp.json()
                text = "\n".join(c.get("text", "") for c in data.get("content", [])).strip()
                return {"ok": True, "provider": "anthropic", "model": runtime.model, "text": text}

            default_base = "http://127.0.0.1:11434/v1" if runtime.provider == "ollama" else "https://api.openai.com/v1"
            base = (s.ai_base_url.strip() or default_base).rstrip("/")
            headers = {"Content-Type": "application/json"}
            if s.ai_api_key:
                headers["Authorization"] = f"Bearer {s.ai_api_key}"
            resp = await client.post(
                f"{base}/chat/completions",
                headers=headers,
                json={
                    "model": runtime.model,
                    "messages": [
                        {"role": "system", "content": system_instruction},
                        {"role": "user", "content": user_prompt},
                    ],
                },
            )
            if resp.status_code >= 400:
                return {
                    "ok": False,
                    "provider": runtime.provider,
                    "model": runtime.model,
                    "text": "",
                    "error": f"AI HTTP {resp.status_code}: {resp.text[:200]}",
                }
            data = resp.json()
            text = data.get("choices", [{}])[0].get("message", {}).get("content", "").strip()
            return {"ok": True, "provider": runtime.provider, "model": runtime.model, "text": text}
    except Exception as exc:
        return {
            "ok": False,
            "provider": runtime.provider,
            "model": runtime.model,
            "text": "",
            "error": str(exc),
        }


async def suggest_extraction_rules_with_ai(payload: dict) -> dict:
    prompt = (
        f"Suggest clean CSS extraction rules for OMNIRADAR.\n"
        f"Target URL: {payload.get('url', '')}\n"
        f"Module: {payload.get('module_slug', 'custom_monitor')}\n"
        f"Page Title: {payload.get('pageTitle', '')}\n"
        f"Headings: {json.dumps(payload.get('headings', [])[:6])}\n"
        f"Detected Repeating Containers: {json.dumps(payload.get('suggestedItemSelectors', [])[:5])}\n"
        f"Detected Price Elements: {json.dumps(payload.get('detectedPriceCandidates', [])[:5])}\n\n"
        'Respond ONLY with valid JSON containing keys "item_selector" (string), '
        '"fields" (array of {"field","selector","attribute"}), and "rationale" (string).'
    )
    res = await generate_ai_text(
        "You are a web extraction architect. Output strictly valid JSON grounded in the provided summary.",
        prompt,
    )
    if not res["ok"]:
        return {"ok": False, "provider": res["provider"], "error": res.get("error")}

    cleaned = res["text"].removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    try:
        parsed = json.loads(cleaned)
        return {"ok": True, "provider": res["provider"], "suggestion": parsed}
    except json.JSONDecodeError:
        return {"ok": False, "provider": res["provider"], "error": "AI response was not valid JSON."}
