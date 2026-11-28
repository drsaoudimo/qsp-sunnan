
import { QSP_SYSTEM_PROMPT } from "../constants";
import { QSPAnalysisResult } from "../types";
import { unseal, EMERGENCY_MODEL_CHAIN, PREFERRED_FAMILIES } from "./keyVault";

/**
 * خدمة QSP عبر OpenRouter — نماذج مجانية فقط.
 * الاتصال يتم مباشرة من المتصفح إلى https://openrouter.ai/api/v1
 * - المفتاح يُسترجع من الخزنة المموّهة (services/keyVault.ts) أو من متغير VITE_OPENROUTER_API_KEY للتجاوز.
 * - قائمة النماذج المجانية تُجلب حيّة من /models (عام، بلا مفتاح) مع تخزين مؤقت 30 دقيقة.
 * - المستخدم يختار النموذج من زر الواجهة (يُحفظ في localStorage)، أو يبقى الوضع "تلقائي"
 *   الذي يجرب أقوى 3 نماذج مجانية متاحة فعلياً ويتدرج تلقائياً عند 404/429.
 */

export interface FreeModel {
  id: string;
  name: string;
  contextLength: number;
  supportsStructured: boolean;
}

const MODELS_URL = "https://openrouter.ai/api/v1/models";
const MODELS_CACHE_KEY = "qsp_free_models_v1";
const SELECTED_MODEL_KEY = "qsp_selected_model";
const MODELS_CACHE_TTL = 30 * 60 * 1000; // 30 دقيقة

const safeLocalStorage = (): Storage | null => {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
};

/** النموذج المختار صراحة: تجاوز .env.local ثم اختيار المستخدم من الواجهة */
export const getSelectedModel = (): string | null => {
  const envModel: string = (import.meta as any).env?.VITE_OPENROUTER_MODEL || "";
  if (envModel) return envModel;
  return safeLocalStorage()?.getItem(SELECTED_MODEL_KEY) || null;
};

export const setSelectedModel = (id: string | null): void => {
  const store = safeLocalStorage();
  if (!store) return;
  if (id) store.setItem(SELECTED_MODEL_KEY, id);
  else store.removeItem(SELECTED_MODEL_KEY);
};

export const modelLabel = (id: string): string => id.replace(/:free$/, "").split("/")[1] || id;

export const formatContext = (n: number): string => {
  if (!n || n <= 0) return "";
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return `${m.toFixed(m.toFixed(1).endsWith(".0") ? 0 : 1)}M`;
  }
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
};

const familyRank = (id: string): number => {
  const i = PREFERRED_FAMILIES.findIndex((f) => id.startsWith(f + "/"));
  return i === -1 ? PREFERRED_FAMILIES.length : i;
};

const sortModels = (models: FreeModel[]): FreeModel[] =>
  models.sort((a, b) =>
    familyRank(a.id) - familyRank(b.id) ||
    Number(b.supportsStructured) - Number(a.supportsStructured) ||
    b.contextLength - a.contextLength ||
    a.id.localeCompare(b.id)
  );

/**
 * قائمة النماذج المجانية المتاحة فعلياً على OpenRouter الآن (حية، مع تخزين مؤقت).
 * نقوم بالفلترة على المعرّفات المنتهية بـ :free فقط.
 */
export const fetchFreeModels = async (force = false): Promise<FreeModel[]> => {
  const store = safeLocalStorage();
  if (!force && store) {
    try {
      const cached = JSON.parse(store.getItem(MODELS_CACHE_KEY) || "null");
      if (cached?.ts && Date.now() - cached.ts < MODELS_CACHE_TTL && Array.isArray(cached.models) && cached.models.length) {
        return cached.models as FreeModel[];
      }
    } catch {
      /* تخزين تالف — نجلب من جديد */
    }
  }

  const res = await fetch(MODELS_URL, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`تعذر جلب قائمة النماذج من OpenRouter (رمز ${res.status}).`);
  const data = await res.json().catch(() => null);
  const raw: any[] = Array.isArray(data?.data) ? data.data : [];

  const seen = new Set<string>();
  const models: FreeModel[] = [];
  for (const m of raw) {
    const id: string = m?.id || "";
    if (!id.endsWith(":free") || seen.has(id)) continue;
    seen.add(id);
    models.push({
      id,
      name: String(m?.name || modelLabel(id)),
      contextLength: Number(m?.context_length) || 0,
      supportsStructured: Array.isArray(m?.supported_parameters)
        ? m.supported_parameters.includes("structured_outputs")
        : true
    });
  }
  if (!models.length) throw new Error("لا توجد نماذج مجانية متاحة حالياً على OpenRouter.");

  const sorted = sortModels(models);
  try {
    store?.setItem(MODELS_CACHE_KEY, JSON.stringify({ ts: Date.now(), models: sorted }));
  } catch {
    /* تخزين ممتلئ — غير حرج */
  }
  return sorted;
};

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

/** بناء سلسلة النماذج: اختيار المستخدم الصريح، أو أقوى 3 نماذج مجانية حية، أو سلسلة الطوارئ */
const resolveChain = async (): Promise<{ models: string[]; explicit: boolean }> => {
  const selected = getSelectedModel();
  if (selected) return { models: [selected], explicit: true };
  let live: FreeModel[] = [];
  try {
    live = await fetchFreeModels();
  } catch {
    /* لا يمكن جلب القائمة الآن — سلسلة الطوارئ */
  }
  if (live.length) return { models: live.slice(0, 3).map((m) => m.id), explicit: false };
  return { models: EMERGENCY_MODEL_CHAIN, explicit: false };
};

export const analyzeQSP = async (inputText: string): Promise<QSPAnalysisResult> => {
  const apiKey = resolveApiKey();
  if (!apiKey) {
    throw new Error("مفتاح OpenRouter غير متوفر. حدّث الخزنة في services/keyVault.ts أو عرّف VITE_OPENROUTER_API_KEY في .env.local.");
  }

  const { models, explicit } = await resolveChain();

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

    // 404 (نموذج حُذف) أو 429 (حد النموذج المجاني): نجرّب البديل التالي، أو نوجه المستخدم للزر
    if ((out.status === 404 || out.status === 429) && !explicit) continue;
    if (explicit && (out.status === 404 || out.status === 429)) {
      lastError = new Error(`${friendlyError(out.status, out.body?.error?.message || "", model)} اختر نموذجاً مجانياً آخر من زر «النموذج» في الأعلى.`);
    }
    throw lastError;
  }
  throw lastError || new Error("فشلت جميع النماذج المجانية. جرّب اختيار نموذج محدد من زر «النموذج» في الأعلى أو حاول لاحقاً.");
};
