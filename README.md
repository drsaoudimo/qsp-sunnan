# QSP — نظام الاستشراف القرآني المرمّز (Quranic Symbolic Prognostics)

تطبيق ويب (React + Vite) يحلل النصوص القرآنية والظواهر الحضارية وفق منهج "الاستشراف القرآني المرمّز" باستخدام نماذج الذكاء الاصطناعي عبر **OpenRouter**.

## Run Locally

**Prerequisites:** Node.js

1. Install dependencies:
   `npm install`
2. Create a `.env.local` file in the project root with your OpenRouter credentials:

   ```bash
   OPENROUTER_API_KEY=sk-or-v1-...        # مفتاحك من https://openrouter.ai/keys
   VITE_OPENROUTER_API_KEY=sk-or-v1-...   # نفس المفتاح (يُقرأ في المتصفح)
   VITE_OPENROUTER_MODEL=google/gemini-3.8-flash
   ```

3. Run the app:
   `npm run dev`

## Notes

- `.env.local` is git-ignored (`*.local`) — never commit your API key.
- The default model is `google/gemini-3.8-flash`; you can swap `VITE_OPENROUTER_MODEL` for any model ID from [openrouter.ai/models](https://openrouter.ai/models) (e.g. `anthropic/claude-sonnet-4.5`, `deepseek/deepseek-chat-v3.1:free`).
- The browser calls OpenRouter directly (`https://openrouter.ai/api/v1/chat/completions`) with structured JSON output (`json_schema`), with an automatic fallback for models that don't support structured outputs.
- Because the key is read client-side (same architecture as the original AI Studio app), anyone using a *deployed* copy of this app could see it. For personal/local use this is fine; for a public deployment, put a server-side proxy in front of OpenRouter instead.
