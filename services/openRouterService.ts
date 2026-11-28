
import { QSP_SYSTEM_PROMPT } from "../constants";
import { QSPAnalysisResult } from "../types";
import { unseal, DEFAULT_MODEL, FREE_MODEL_CHAIN } from "./keyVault";

/**
 * خدمة QSP عبر OpenRouter — نماذج مجانية فقط.
 * الاتصال يتم مباشرة من المتصفح إلى https://openrouter.ai/api/v1/chat/completions
 * - المفتاح يُسترجع من الخزنة المموّهة (services/keyVault.ts) أو من متغير VITE_OPENROUTER_API_KEY للتجاوز.
 * - الافتراضي أقوى نموذج مجاني مستقر، مع تدرّج تلقائي للبدائل المجانية عند 404/429.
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

const friendlyError = (status: number, apiMessage: string, model = ""): string => {
  const m = model ? ` [${model}]` : "";
  if (status === 401) return "مفتاح OpenRouter غير صالح أو منتهي (401). حدّث المفتاح المشفر في services/keyVault.ts ثم أعد البناء.";
  if (status === 402) return "لا يوجد رصيد كافٍ في حساب OpenRouter (402). النماذج المجانية (المنتهية بـ :free) لا تستهلك رصيداً — تأكد أن النموذج الحالي مجاني.";
  if (status === 404) return `النموذج ${m} غير متاح حالياً على OpenRouter (404).`;
  if (status === 429) return "تم تجاوز حد الطلبات المجانية (429: 20 طلب/دقيقة و50 طلب/يوم). جرّب نموذجاً آخر أو انتظر — وسنجرّب البدائل تلقائياً.";
  if (status >= 500) return "خوادم OpenRouter أو مزوّد النموذج تواجه مشكلة مؤقتة. يرجى المحاولة لاحقاً.";
  return apiMessage || `تعذر الاتصال بمحرك OpenRouter (رمز ${status}).`;
};

const resolveApiKey = (): string => {
  const envKey: string = (import.meta as any).env?.VITE_OPENROUTER_API_KEY || "";
  return envKey || unseal();
};

/** نموذج يدعم المخرجات المهيكلة؟ رسائل الرفض الشائعة من المزوّدين */
const isSchemaRejection = (body: any): boolean =>
  /response_format|json_schema|schema|structured/i.test(String(body?.error?.message || ""));

const callOpenRouter = async (apiKey: string, model: string, inputText: string, withSchema: boolean) => {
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
      body: JSON.stringify(buildPayload(inputText, model, withSchema))
    });
  } catch {
    throw new Error("عذراً، تعذر الاتصال بخوادم OpenRouter (خطأ في الشبكة). يرجى التأكد من اتصالك والمحاولة مرة أخرى.");
  }
  const body = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, body };
};

const parseResult = (body: any, model: string): QSPAnalysisResult => {
  const content: string = body?.choices?.[0]?.message?.content ?? "";
  if (!content) throw new Error("لم يتم استلام استجابة من المحرك.");

  let parsed: QSPAnalysisResult;
  try {
    parsed = extractJson(content) as QSPAnalysisResult;
  } catch {
    console.error("تعذر تحليل استجابة الموديل:", content.slice(0, 500));
    throw new Error(`عاد النموذج ${model} ببيانات غير صالحة. أعد المحاولة أو اختر نموذجاً مجانياً آخر عبر VITE_OPENROUTER_MODEL.`);
  }

  if (!parsed || typeof parsed.title !== "string" || !Array.isArray(parsed.variables)) {
    throw new Error("استجابة الموديل غير مكتملة. أعد المحاولة أو جرّب نموذجاً آخر.");
  }
  return parsed;
};

export const analyzeQSP = async (inputText: string): Promise<QSPAnalysisResult> => {
  const apiKey = resolveApiKey();
  if (!apiKey) {
    throw new Error("مفتاح OpenRouter غير متوفر. حدّث الخزنة في services/keyVault.ts أو عرّف VITE_OPENROUTER_API_KEY في .env.local.");
  }

  const envModel: string = (import.meta as any).env?.VITE_OPENROUTER_MODEL || "";
  const preferred = envModel || DEFAULT_MODEL;
  // سلسلة مجانية بالكامل: المفضّل أولاً ثم البدائل المجانية
  const models = [preferred, ...FREE_MODEL_CHAIN.filter((m) => m !== preferred)];

  let lastError: Error | null = null;
  for (const model of models) {
    let out = await callOpenRouter(apiKey, model, inputText, true);

    // بعض النماذج ترفض المخرجات المهيكلة — نعيد المحاولة على النموذج نفسه بدونها
    if (!out.ok && out.status === 400 && isSchemaRejection(out.body)) {
      out = await callOpenRouter(apiKey, model, inputText, false);
    }

    if (out.ok) {
      return parseResult(out.body, model);
    }

    console.error(`OpenRouter Error (${model}):`, out.status, out.body?.error?.message || "");
    lastError = new Error(friendlyError(out.status, out.body?.error?.message || "", model));

    // 404 (نموذج حُذف) أو 429 (حد النموذج المجاني اليومي): نجرّب البديل المجاني التالي
    if (out.status === 404 || out.status === 429) continue;
    throw lastError;
  }
  throw lastError || new Error("تعذر تنفيذ التحليل عبر جميع النماذج المجانية. حاول لاحقاً.");
};
