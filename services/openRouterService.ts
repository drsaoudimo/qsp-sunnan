
import { QSP_SYSTEM_PROMPT } from "../constants";
import { QSPAnalysisResult } from "../types";

/**
 * خدمة QSP عبر OpenRouter.
 * الاتصال يتم مباشرة من المتصفح إلى https://openrouter.ai/api/v1/chat/completions
 * باستخدام المفتاح المعرّف في ملف .env.local (متغيرات VITE_*).
 */

const QSP_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    coreVerse: { type: "string" },
    analysisText: { type: "string" },
    algebra: {
      type: "array",
      items: { type: "string" }
    },
    variables: {
      type: "array",
      items: {
        type: "object",
        properties: {
          symbol: { type: "string" },
          name: { type: "string" },
          value: { type: "number" },
          description: { type: "string" }
        },
        required: ["symbol", "name", "value", "description"],
        additionalProperties: false
      }
    },
    article: {
      type: "object",
      properties: {
        intro: { type: "string" },
        forecasting: { type: "string" },
        modeling: { type: "string" },
        remedies: { type: "string" }
      },
      required: ["intro", "forecasting", "modeling", "remedies"],
      additionalProperties: false
    },
    status: { type: "string", enum: ["Safe", "Warning", "Critical", "Collapse"] },
    recommendations: {
      type: "array",
      items: { type: "string" }
    },
    disclaimer: { type: "string" }
  },
  required: ["title", "coreVerse", "analysisText", "algebra", "variables", "article", "status", "recommendations", "disclaimer"],
  additionalProperties: false
} as const;

const buildUserMessage = (inputText: string) =>
  `قم بإجراء تحليل QSP معمق ومفصل جداً للمدخل التالي، مع كتابة مقال فقهي شرعي رصين يتجاوز 3500 حرف في مجمله، مع الالتزام التام باللغة الأصولية: "${inputText}"`;

const buildPayload = (inputText: string, model: string, withSchema: boolean) => {
  const payload: Record<string, unknown> = {
    model,
    temperature: 0.7,
    messages: [
      { role: "system", content: QSP_SYSTEM_PROMPT },
      { role: "user", content: buildUserMessage(inputText) }
    ]
  };
  if (withSchema) {
    payload.response_format = {
      type: "json_schema",
      json_schema: {
        name: "qsp_analysis",
        strict: true,
        schema: QSP_SCHEMA
      }
    };
  } else {
    // خطة بديلة للنماذج التي لا تدعم المخرجات المهيكلة
    payload.messages = [
      { role: "system", content: QSP_SYSTEM_PROMPT + "\n\nمهم جداً: أجب بكائن JSON صالح فقط، دون أي نص قبل أو بعد الكائن." },
      { role: "user", content: buildUserMessage(inputText) }
    ];
  }
  return payload;
};

/** استخراج كائن JSON من نص الموديل (يتسامح مع أسوار الكود والنصوص الزائدة) */
export const extractJson = (raw: string): unknown => {
  let text = raw.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1].trim()) text = fence[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end > start) text = text.slice(start, end + 1);
  return JSON.parse(text);
};

const friendlyError = (status: number, apiMessage: string): string => {
  if (status === 401) return "مفتاح OpenRouter غير صالح أو منتهي (401). تأكد من OPENROUTER_API_KEY في ملف .env.local ثم أعد تشغيل الخادم.";
  if (status === 402) return "لا يوجد رصيد كافٍ في حساب OpenRouter (402). يرجى شحن الحساب من openrouter.ai/credits.";
  if (status === 404) return "النموذج المحدد غير موجود على OpenRouter (404). غيّر VITE_OPENROUTER_MODEL في ملف .env.local.";
  if (status === 429) return "تم تجاوز حد الطلبات المسموح (429). انتظر قليلاً ثم أعد المحاولة.";
  if (status >= 500) return "خوادم OpenRouter أو مزوّد النموذج تواجه مشكلة مؤقتة. يرجى المحاولة لاحقاً.";
  return apiMessage || `تعذر الاتصال بمحرك OpenRouter (رمز ${status}).`;
};

export const analyzeQSP = async (inputText: string): Promise<QSPAnalysisResult> => {
  const env = (import.meta as any).env || {};
  const apiKey: string = env.VITE_OPENROUTER_API_KEY || "";
  const model: string = env.VITE_OPENROUTER_MODEL || "google/gemini-3.8-flash";

  if (!apiKey) {
    throw new Error("مفتاح OpenRouter غير مضبوط. أضف OPENROUTER_API_KEY إلى ملف .env.local ثم أعد تشغيل خادم التطوير.");
  }

  let res: Response;
  try {
    res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": typeof window !== "undefined" ? window.location.origin : "http://localhost:3000",
        "X-Title": "QSP - Quranic Symbolic Prognostics"
      },
      body: JSON.stringify(buildPayload(inputText, model, true))
    });
  } catch {
    throw new Error("عذراً، تعذر الاتصال بخوادم OpenRouter (خطأ في الشبكة). يرجى التأكد من اتصالك والمحاولة مرة أخرى.");
  }

  const rawBody = await res.text();
  let body: any = null;
  try { body = JSON.parse(rawBody); } catch { /* استجابة غير JSON */ }

  if (!res.ok) {
    // بعض النماذج ترفض المخرجات المهيكلة — نعيد المحاولة بدونه
    if (res.status === 400 && body?.error?.message &&
        /response_format|json_schema|schema|structured/i.test(String(body.error.message))) {
      const retry = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": typeof window !== "undefined" ? window.location.origin : "http://localhost:3000",
          "X-Title": "QSP - Quranic Symbolic Prognostics"
        },
        body: JSON.stringify(buildPayload(inputText, model, false))
      });
      const retryBody = await retry.json().catch(() => null);
      if (!retry.ok) throw new Error(friendlyError(retry.status, retryBody?.error?.message || ""));
      body = retryBody;
    } else {
      console.error("OpenRouter API Error:", res.status, body?.error?.message || rawBody);
      throw new Error(friendlyError(res.status, body?.error?.message || ""));
    }
  }

  const content: string = body?.choices?.[0]?.message?.content ?? "";
  if (!content) throw new Error("لم يتم استلام استجابة من المحرك.");

  let parsed: QSPAnalysisResult;
  try {
    parsed = extractJson(content) as QSPAnalysisResult;
  } catch {
    console.error("تعذر تحليل استجابة الموديل:", content.slice(0, 500));
    throw new Error("عاد الموديل ببيانات غير صالحة. أعد المحاولة أو جرّب نموذجاً آخر عبر VITE_OPENROUTER_MODEL.");
  }

  if (!parsed || typeof parsed.title !== "string" || !Array.isArray(parsed.variables)) {
    throw new Error("استجابة الموديل غير مكتملة. أعد المحاولة أو جرّب نموذجاً آخر.");
  }

  return parsed;
};
