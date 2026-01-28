
import { GoogleGenAI, Type, Schema } from "@google/genai";
import { AnalysisResult, SentimentType } from "../types";

const MODEL_NAME = "gemini-2.5-flash";

// JSON Schema for structured output
const sentimentSchema: Schema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      sentiment: {
        type: Type.STRING,
        enum: ["Very Positive", "Positive", "Neutral", "Negative", "Very Negative"],
        description: "The granular sentiment classification on a 5-point scale.",
      },
      emotion: {
        type: Type.STRING,
        description: "The primary specific emotion (e.g., Joy, Anger, Sadness, Surprise, Frustration, Gratitude, Relief, Apprehension).",
      },
      emotionEmoji: {
        type: Type.STRING,
        description: "A single unicode emoji representing the specific emotion detected.",
      },
      explanation: {
        type: Type.STRING,
        description: "A detailed but concise reasoning (max 25 words) highlighting subtext, tone, or specific linguistic cues (e.g., 'Passive-aggressive phrasing suggests hidden frustration').",
      },
      isSarcastic: {
        type: Type.BOOLEAN,
        description: "True if the text contains sarcasm, irony, or satire.",
      },
      confidence: {
        type: Type.NUMBER,
        description: "Confidence score between 0.0 and 1.0.",
      },
      keywords: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: "List of key words or phrases that influenced the sentiment decision.",
      },
    },
    required: ["sentiment", "emotion", "emotionEmoji", "explanation", "isSarcastic", "confidence", "keywords"],
  },
};

export class GeminiError extends Error {
  constructor(
    message: string, 
    public code: 'AUTH_ERROR' | 'RATE_LIMIT' | 'SERVER_ERROR' | 'SAFETY_BLOCK' | 'PARSE_ERROR' | 'INVALID_REQUEST' | 'UNKNOWN',
    public solution?: string,
    public status?: number
  ) {
    super(message);
    this.name = 'GeminiError';
  }
}

const cleanJsonString = (str: string): string => {
  let clean = str.replace(/```json\n?|```/g, '').trim();
  const start = clean.indexOf('[');
  const end = clean.lastIndexOf(']');
  if (start !== -1 && end !== -1) {
    clean = clean.substring(start, end + 1);
  }
  return clean;
};

export const analyzeSentimentBatch = async (
  texts: string[],
  apiKey: string
): Promise<Omit<AnalysisResult, 'id' | 'timestamp' | 'text'>[]> => {
  if (!apiKey) {
    throw new GeminiError(
      "API Key is missing", 
      "AUTH_ERROR", 
      "Please configure your API key in the settings menu."
    );
  }
  if (texts.length === 0) return [];

  const ai = new GoogleGenAI({ apiKey });

  const prompt = `
    Conduct a highly nuanced sentiment and emotional analysis on the following texts.
    
    Guidelines:
    - Sentiment: Use the full range (Very Positive, Positive, Neutral, Negative, Very Negative).
    - Subtext: Look for passive-aggression, hyperbole, or understated praise.
    - Context: Consider common idioms and modern digital vernacular.
    - Explanation: Focus on 'how' the tone is conveyed, not just 'what' is said.
    
    Texts to analyze:
    ${JSON.stringify(texts)}
  `;

  try {
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: sentimentSchema,
        systemInstruction: "You are a world-class computational linguist specialized in sentiment analysis and affect detection. You excel at identifying subtle shifts in tone, sarcasm, and complex emotional states in short-form text.",
        temperature: 0.35, // Slightly higher for more descriptive and nuanced explanations
      },
    });

    if (!response.candidates || response.candidates.length === 0) {
      throw new GeminiError(
        "Analysis blocked by safety filters.", 
        "SAFETY_BLOCK",
        "The content may violate safety policies. Try rephrasing the text."
      );
    }

    const jsonText = response.text;
    if (!jsonText) {
       throw new GeminiError("Received empty response from AI model.", "SERVER_ERROR");
    }

    let parsedData;
    try {
      parsedData = JSON.parse(cleanJsonString(jsonText));
    } catch (e) {
      throw new GeminiError("Failed to process model response.", "PARSE_ERROR");
    }

    if (!Array.isArray(parsedData)) {
      throw new GeminiError("Invalid response structure.", "PARSE_ERROR");
    }

    return parsedData.map((item) => ({
      sentiment: (item.sentiment as SentimentType) || SentimentType.NEUTRAL,
      emotion: item.emotion || "Neutral",
      emotionEmoji: item.emotionEmoji || "😐",
      explanation: item.explanation || "No explanation provided.",
      isSarcastic: !!item.isSarcastic,
      confidence: typeof item.confidence === 'number' ? item.confidence : 0.5,
      keywords: Array.isArray(item.keywords) ? item.keywords : [],
    }));

  } catch (error: any) {
    if (error instanceof GeminiError) throw error;
    const msg = error.message || '';
    const status = error.status || error.response?.status;

    if (msg.includes('401') || msg.includes('403') || status === 401 || status === 403) {
      throw new GeminiError("Invalid API Key or Permissions.", "AUTH_ERROR", "Verify your API key.", status);
    }
    
    if (msg.includes('429') || status === 429) {
      throw new GeminiError("Rate limit exceeded.", "RATE_LIMIT", "Please wait a moment.", 429);
    }

    throw new GeminiError("An unexpected error occurred.", "UNKNOWN", "Check internet and try again.", status);
  }
};
