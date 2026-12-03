export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  AI?: Ai;
  GEMINI_API_KEY?: string;
  DEEPGRAM_API_KEY?: string;
  AI_GATEWAY_API_KEY?: string;
  SESSION_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
  APP_ORIGIN?: string;
  VAPI_PUBLIC_KEY?: string;
  VAPI_ASSISTANT_ID?: string;
  VAPI_VOICE_MEGHNA?: string;
  VAPI_VOICE_AANYA?: string;
}
