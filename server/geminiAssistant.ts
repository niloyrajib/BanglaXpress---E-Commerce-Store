import { GoogleGenAI, Type } from '@google/genai';
import { OFFICIAL_CATEGORIES } from '../src/utils/categoryTaxonomy.ts';

export interface AiAssistRequestPayload {
  task: 'full_enrichment' | 'translate_bn' | 'seo_only' | 'faqs_only';
  targetLanguage?: 'en' | 'bn' | 'both';
  supplierName: string;
  supplierTitle: string;
  supplierDescription: string;
  specifications: Record<string, string>;
  currency: string;
  supplierPrice: number;
}

export interface AiAssistResponsePayload {
  suggestedTitleEn: string;
  suggestedTitleBn: string;
  shortDescriptionEn: string;
  seoDescriptionEn: string;
  banglaDescription: string;
  summarizedSpecifications: Record<string, string>;
  suggestedCategory: string;
  suggestedTags: string[];
  seoMetaTitle: string;
  seoMetaDescription: string;
  faqs: Array<{ question: string; answer: string }>;
  modelUsed: string;
}

export async function runGeminiProductAssistant(
  payload: AiAssistRequestPayload
): Promise<AiAssistResponsePayload> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment. Configure your Gemini API key in Settings > Secrets to run AI enrichment.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });

  const allowedCategoryList = OFFICIAL_CATEGORIES.map((c) => c.name).join(', ');
  const specsJson = JSON.stringify(payload.specifications || {}, null, 2);

  const prompt = `
Analyze the retrieved supplier product data below and generate structured e-commerce catalog content for BanglaXpress (Bangladesh).

CRITICAL ACCURACY RULES:
1. ONLY use facts explicitly present in the supplied Supplier Title, Supplier Description, and Specifications below.
2. NEVER invent technical specifications, battery capacities, wattages, materials, warranty periods, certifications (CE/FCC/IPX), or delivery promises that are not explicitly stated in the source text.
3. If the source text is in Chinese or broken English, translate faithfully into clear English and natural Bengali.
4. Pick suggestedCategory STRICTLY from this exact list of BanglaXpress categories: ${allowedCategoryList}.

Retrieved Supplier Source:
- Supplier Marketplace: ${payload.supplierName}
- Raw Title: ${payload.supplierTitle}
- Raw Description: ${payload.supplierDescription || '(No description provided by supplier)'}
- Raw Specifications JSON: ${specsJson}
- Task Mode: ${payload.task}
`.trim();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'You are a factual E-commerce Catalog & SEO/AEO Merchandising Assistant for BanglaXpress. Strictly ground every word in the provided supplier source fields. Do not fabricate specs, warranties, or claims.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          suggestedTitleEn: { type: Type.STRING },
          suggestedTitleBn: { type: Type.STRING },
          shortDescriptionEn: { type: Type.STRING },
          seoDescriptionEn: { type: Type.STRING },
          banglaDescription: { type: Type.STRING },
          specEntries: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                key: { type: Type.STRING },
                value: { type: Type.STRING }
              },
              required: ['key', 'value']
            }
          },
          suggestedCategory: { type: Type.STRING },
          suggestedTags: {
            type: Type.ARRAY,
            items: { type: Type.STRING }
          },
          seoMetaTitle: { type: Type.STRING },
          seoMetaDescription: { type: Type.STRING },
          faqs: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                answer: { type: Type.STRING }
              },
              required: ['question', 'answer']
            }
          }
        },
        required: [
          'suggestedTitleEn',
          'suggestedTitleBn',
          'shortDescriptionEn',
          'seoDescriptionEn',
          'banglaDescription',
          'specEntries',
          'suggestedCategory',
          'suggestedTags',
          'seoMetaTitle',
          'seoMetaDescription',
          'faqs'
        ]
      }
    }
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as {
    suggestedTitleEn: string;
    suggestedTitleBn: string;
    shortDescriptionEn: string;
    seoDescriptionEn: string;
    banglaDescription: string;
    specEntries: Array<{ key: string; value: string }>;
    suggestedCategory: string;
    suggestedTags: string[];
    seoMetaTitle: string;
    seoMetaDescription: string;
    faqs: Array<{ question: string; answer: string }>;
  };

  const summarizedSpecifications: Record<string, string> = {};
  (parsed.specEntries || []).forEach((item) => {
    if (item.key?.trim() && item.value?.trim()) {
      summarizedSpecifications[item.key.trim()] = item.value.trim();
    }
  });

  return {
    suggestedTitleEn: parsed.suggestedTitleEn || payload.supplierTitle,
    suggestedTitleBn: parsed.suggestedTitleBn || '',
    shortDescriptionEn: parsed.shortDescriptionEn || '',
    seoDescriptionEn: parsed.seoDescriptionEn || payload.supplierDescription,
    banglaDescription: parsed.banglaDescription || '',
    summarizedSpecifications,
    suggestedCategory: OFFICIAL_CATEGORIES.some((c) => c.name === parsed.suggestedCategory)
      ? parsed.suggestedCategory
      : 'Home & Kitchen',
    suggestedTags: Array.isArray(parsed.suggestedTags) ? parsed.suggestedTags.slice(0, 10) : [],
    seoMetaTitle: parsed.seoMetaTitle || parsed.suggestedTitleEn,
    seoMetaDescription: parsed.seoMetaDescription || parsed.shortDescriptionEn,
    faqs: Array.isArray(parsed.faqs) ? parsed.faqs.slice(0, 6) : [],
    modelUsed: 'gemini-4-hydrogen'
  };
}
