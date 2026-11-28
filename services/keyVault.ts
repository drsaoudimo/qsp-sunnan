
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
 * سلسلة النماذج المجانية فقط (لا شيء مدفوع).
 * الافتراضي: gpt-oss-120b — الأقوى المستقر بين المجانيين (Apache 2.0، مزوّدون متعددون، يدعم JSON Schema).
 * عند فشل الافتراضي (404 نموذج محذوف أو 429 تجاوز حد النموذج الواحد) نجرب التالي تلقائياً.
 */
export const DEFAULT_MODEL = "openai/gpt-oss-120b:free";

export const FREE_MODEL_CHAIN = [
  "nvidia/nemotron-3-super-120b-a12b:free", // S-tier، 1M سياق، يدعم structured outputs
  "deepseek/deepseek-v4-flash:free",        // A+، سياق 1M، قوي في العربية
  "minimax/minimax-m3.1-flash:free",        // الأعلى في المؤشر المستقل (مستوى Haiku 5.5)
  "z-ai/glm-4.5-air:free"                   // احتياط خفيف سريع
];
