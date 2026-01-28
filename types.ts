
export enum SentimentType {
  VERY_POSITIVE = 'Very Positive',
  POSITIVE = 'Positive',
  NEUTRAL = 'Neutral',
  NEGATIVE = 'Negative',
  VERY_NEGATIVE = 'Very Negative',
}

export interface AnalysisResult {
  id: string;
  text: string;
  source?: string;
  sentiment: SentimentType;
  confidence: number;
  keywords: string[];
  emotion: string;
  emotionEmoji: string;
  explanation: string;
  isSarcastic: boolean;
  timestamp: number;
}

export interface ChartDataPoint {
  name: string;
  value: number;
  fill: string;
}

export interface BatchProgress {
  total: number;
  processed: number;
  errors: number;
  isProcessing: boolean;
}

export interface ErrorDetails {
  title: string;
  message: string;
  solution?: string;
  code?: string;
  status?: number;
}

export type InputMode = 'single' | 'batch';
export type FilterType = 'ALL' | SentimentType;
