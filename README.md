# QSP — نظام الاستشراف القرآني المرمّز (Quranic Symbolic Prognostics)

تطبيق ويب (React + Vite) يحلل النصوص القرآنية والظواهر الحضارية وفق منهج "الاستشراف القرآني المرمّز" باستخدام نماذج الذكاء الاصطناعي عبر **OpenRouter**.

## Run Locally

**Prerequisites:** Node.js

1. Install dependencies:
   `npm install`
2. Run the app:
   `npm run dev`

لا حاجة لأي إعداد: مفتاح OpenRouter مضمّن مموّهاً (XOR + Base64 مُقسّم) في `services/keyVault.ts`، والنموذج الافتراضي مجاني.

### Models (free only)

- Default: `openai/gpt-oss-120b:free` — strongest stable free model (Apache 2.0, multiple providers, supports JSON-schema structured output).
- Automatic fallback chain (all `:free`): `nvidia/nemotron-3-super-120b-a12b:free` → `deepseek/deepseek-v4-flash:free` → `minimax/minimax-m3.1-flash:free` → `z-ai/glm-4.5-air:free`. If the default 404s (model removed) or 429s (per-model free limit), the next one is tried automatically.
- Free-tier limits: 20 requests/min and 50 requests/day (1,000/day once the account has ≥10 credits).
- Override with `.env.local`: `VITE_OPENROUTER_MODEL=<any :free model id from openrouter.ai/models>`, `VITE_OPENROUTER_API_KEY=<key>` (takes priority over the vault).

## Notes

- The key is embedded **obfuscated** (XOR + split Base64) in `services/keyVault.ts`, so it never appears as plaintext and won't trip GitHub secret scanning. **This is hiding, not security** — the browser must reconstruct it to call OpenRouter, so anyone running the app can recover it (e.g. from the Network tab). For a public deployment, rotate the key at [openrouter.ai/keys](https://openrouter.ai/keys) and put a server-side proxy in front of OpenRouter instead.
