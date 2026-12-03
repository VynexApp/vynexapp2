import { GoogleGenAI, ThinkingLevel } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

export async function translateText(
  text: string,
  targetLanguageName: string,
  targetLanguageCode: string
): Promise<{ translatedText: string; targetLanguage: string }> {
  const clean = text.trim();
  if (!clean) {
    throw new Error('Text to translate cannot be empty');
  }
  if (clean.length > 4000) {
    throw new Error('Text exceeds 4000 character translation limit');
  }

  const ai = getAiClient();
  if (!ai) {
    const err = new Error('Translation service unavailable: GEMINI_API_KEY is not configured on the server.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Translate the following user content into ${targetLanguageName} (${targetLanguageCode}). Preserve tone, punctuation, line breaks, and emojis. Output ONLY the translated text without quotes, explanations, or commentary.\n\nContent:\n${clean}`,
    config: {
      systemInstruction:
        'You are a precise multilingual translator for a global social platform. Return solely the translated text in the requested target language.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const output = response.text?.trim();
  if (!output) {
    throw new Error('Translation model returned an empty response');
  }

  return {
    translatedText: output,
    targetLanguage: targetLanguageCode,
  };
}
