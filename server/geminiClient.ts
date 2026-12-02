import { GoogleGenAI, type GenerateContentParameters, type GenerateContentResponse } from '@google/genai';

const GEMINI_TEXT_MODEL_CHAIN = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite'
] as const;

export function getServerGeminiApiKey(): string {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment. Configure GEMINI_API_KEY in cPanel Node.js App Environment Variables, server .env, or Settings > Secrets.'
    );
  }
  return apiKey;
}

export function createServerGeminiClient(): GoogleGenAI {
  const apiKey = getServerGeminiApiKey();
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 20000,
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });
}

export function extractCleanGeminiErrorMessage(err: unknown): string {
  const rawMsg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : 'Unexpected error communicating with Gemini AI service.';

  const trimmed = rawMsg.trim();
  const jsonStart = trimmed.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(trimmed.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
        message?: string;
      };
      const nestedMsg = parsed?.error?.message || parsed?.message;
      const status = parsed?.error?.status;
      if (nestedMsg) {
        return status ? `${nestedMsg} (${status})` : nestedMsg;
      }
    } catch {
      // fall back to trimmed string
    }
  }
  return trimmed;
}

function isRetryableOrFallbackableError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || '').toLowerCase();
  return (
    status === 404 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('resource_exhausted') ||
    msg.includes('not found') ||
    msg.includes('deadline') ||
    msg.includes('timeout') ||
    msg.includes('econnreset')
  );
}

export function stripMarkdownJsonFences(rawText: string | undefined): string {
  const text = String(rawText ?? '').trim();
  if (!text) return '{}';
  if (text.startsWith('```')) {
    return text
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return text;
}

export async function generateGeminiContentResilient(
  params: Omit<GenerateContentParameters, 'model'> & { preferredModel?: string }
): Promise<{ response: GenerateContentResponse; modelUsed: string }> {
  const ai = createServerGeminiClient();
  const { preferredModel, ...restParams } = params;
  const candidateModels = preferredModel
    ? Array.from(new Set([preferredModel, ...GEMINI_TEXT_MODEL_CHAIN]))
    : [...GEMINI_TEXT_MODEL_CHAIN];

  let lastError: unknown = null;

  for (let i = 0; i < candidateModels.length; i++) {
    const model = candidateModels[i];
    try {
      const response = await ai.models.generateContent({
        ...restParams,
        model
      });
      return { response, modelUsed: model };
    } catch (err: any) {
      lastError = err;
      const hasNext = i < candidateModels.length - 1;
      if (!hasNext || !isRetryableOrFallbackableError(err)) {
        throw new Error(extractCleanGeminiErrorMessage(err));
      }
      // Brief backoff before falling back to next Gemini model
      await new Promise((resolve) => setTimeout(resolve, 250 * (i + 1)));
    }
  }

  throw new Error(extractCleanGeminiErrorMessage(lastError));
}
