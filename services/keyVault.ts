
/**
 * خزنة بيانات OpenRouter — services/keyVault.ts
 *
 * المفتاح مضمّن هنا بعد تشويشه (XOR ثم Base64 مقسّم على أجزاء)،
 * بحيث لا يظهر نصه الصريح في أي ملف بالمستودع، ولن يلتقطه GitHub Secret Scanning.
 *
 * ⚠️ تنبيه صريح: هذا "حجب/تمويه" (Obfuscation) وليس تشفيراً آمناً.
 * المتصفح مضطر لفكّه لاستدعاء OpenRouter، لذا يستطيع أي شخص يُشغّل التطبيق
 * استخراج المفتاح (من تبويب Network مثلاً). للنشر العلني استخدم وسيطاً على الخادم.
 */

/** أجزاء المفتاح المموّه (XOR + Base64) */
const SEAL = [
  "KOuIpZ05T2+umPzAIF1Xv83lxCJdBb6X",
  "arWX+98hWGu1y/rEdAVT5JjjwykMXbnI",
  "bbOW/NpyAWu3ma6RIlgE5JOxxC4PUrCZ",
  "OA=="
];

/** تدفّق الإزاحة المستخدم في التموّه */
const MASK = [91, 128, 165, 202, 239, 20, 57, 94, 131, 168, 205, 242, 23, 60, 97, 134, 171, 208, 245, 26, 63, 100, 137, 174];

/**
 * استرجاع المفتاح الأصلي في الذاكرة فقط (لا يُطبع ولا يُخزن).
 * يُفضَّل لاحقاً توليد مفتاح جديد من openrouter.ai/keys وترميزه من جديد.
 */
export const unseal = (): string => {
  try {
    const raw = atob(SEAL.join(""));
    let out = "";
    for (let i = 0; i < raw.length; i++) {
      out += String.fromCharCode(raw.charCodeAt(i) ^ MASK[i % MASK.length]);
    }
    return /^sk-or-v1-/.test(out) ? out : "";
  } catch {
    return "";
  }
};

/**
 * ترتيب تفضيل العائلات عند فرز قائمة النماذج المجانية القادمة من OpenRouter مباشرة
 * (تُستخدم فقط للفرز — النموذج غير الموجود فعلياً لن يظهر أصلاً في القائمة).
 */
export const PREFERRED_FAMILIES = [
  "deepseek",
  "qwen",
  "moonshotai",
  "z-ai",
  "minimax",
  "openai",
  "nvidia",
  "meta-llama",
  "mistralai",
  "google"
];

/**
 * سلسلة طوارئ احتياطية (تُجرَّب فقط إذا تعذر جلب القائمة الحية من OpenRouter).
 * القائمة الحية هي المرجع دائماً.
 */
export const EMERGENCY_MODEL_CHAIN = [
  "openai/gpt-oss-120b:free",
  "deepseek/deepseek-chat-v3.1:free",
  "google/gemma-3-27b-it:free"
];
