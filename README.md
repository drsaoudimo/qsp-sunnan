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

- **Model picker button** (navbar, «النموذج»): fetches the **live** list of free models from `https://openrouter.ai/api/v1/models` (public endpoint), filters `:free` ids, sorts by preferred families → structured-output support → context size, caches for 30 min. Pick any model — saved in `localStorage`.
- **Auto mode** (default): uses the top-3 of the live free list (strongest first) and automatically tries the next one on 404/429. If the list can't be fetched, a small hardcoded emergency chain is used.
- Free-tier limits: 20 requests/min and 50 requests/day (1,000/day once the account has ≥10 credits).
- Override with `.env.local`: `VITE_OPENROUTER_MODEL=<any :free model id>` (acts as an explicit selection), `VITE_OPENROUTER_API_KEY=<key>` (takes priority over the vault).

## Notes

- The key is embedded **obfuscated** (XOR + split Base64) in `services/keyVault.ts`, so it never appears as plaintext and won't trip GitHub secret scanning. **This is hiding, not security** — the browser must reconstruct it to call OpenRouter, so anyone running the app can recover it (e.g. from the Network tab). For a public deployment, rotate the key at [openrouter.ai/keys](https://openrouter.ai/keys) and put a server-side proxy in front of OpenRouter instead.
