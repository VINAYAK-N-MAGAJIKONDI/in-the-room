import type { InternalClientConfig } from '../shared/clients';
import type { PerceptionInterpretation, ScorecardDimension, TherapistProfile } from '../shared/types';
import type { ExtractedMemoryPayload } from './memory';

const GEMINI_TEXT_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite-preview',
  'gemini-3-flash-preview',
];
const GEMINI_TTS_MODEL = 'gemini-2.5-flash-preview-tts';

export async function generateClientReplyWithGemini(
  apiKey: string,
  systemPrompt: string,
  history: Array<{ speaker: 'therapist' | 'client'; content: string }>
): Promise<string> {
  const contents = history.map((t) => ({
    role: t.speaker === 'therapist' ? 'user' : 'model',
    parts: [{ text: t.content }],
  }));

  let lastError = 'Gemini reply failed.';
  for (const model of GEMINI_TEXT_MODELS) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: {
            temperature: 0.75,
            maxOutputTokens: 200,
          },
        }),
      }
    );

    if (res.ok) {
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const reply = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (reply) return reply;
      lastError = `Gemini (${model}) returned an empty reply.`;
      continue;
    }

    const errText = await res.text();
    lastError = `Gemini (${model}) failed (${res.status}): ${errText.slice(0, 200)}`;
    if (res.status !== 503 && res.status !== 429 && res.status !== 404) {
      throw new Error(lastError);
    }
  }
  throw new Error(lastError);
}

async function callGeminiJson(apiKey: string, prompt: string, temperature: number): Promise<string> {
  let lastError = 'Gemini request failed.';
  for (const model of GEMINI_TEXT_MODELS) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature,
            responseMimeType: 'application/json',
          },
        }),
      }
    );

    if (res.ok) {
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (rawText) return rawText;
      lastError = `Gemini (${model}) returned an empty response.`;
      continue;
    }

    const errText = await res.text();
    lastError = `Gemini (${model}) failed (${res.status}): ${errText.slice(0, 200)}`;
    if (res.status !== 503 && res.status !== 429 && res.status !== 404) {
      throw new Error(lastError);
    }
  }
  throw new Error(lastError);
}

export async function summarizeWithGemini(
  apiKey: string,
  transcript: Array<{ speaker: 'therapist' | 'client'; content: string; turnIndex: number }>,
  client: InternalClientConfig,
  sessionNumber: number
): Promise<ExtractedMemoryPayload> {
  const formattedTranscript = transcript
    .map((m) => `${m.speaker === 'therapist' ? 'Therapist' : client.name}: ${m.content}`)
    .join('\n');

  const prompt = `You are a careful clinical-training memory extractor for a simulated therapy session.
Extract ONLY what actually occurred in the transcript below. Never invent therapist suggestions, client facts, or breakthroughs that did not happen.

Client: ${client.name} (${client.age}, ${client.occupation}, ${client.location}) — Session ${sessionNumber}
Transcript:
${formattedTranscript}

Return a valid JSON object matching this exact schema:
{
  "summaryText": "2-3 concise sentences summarizing what was actually discussed.",
  "topics": ["short topic labels"],
  "unresolved": ["topics left open or uncertain"],
  "agreedActions": ["explicit intentions or steps the client agreed to try, or empty array if none"],
  "developments": ["any new events between sessions the client mentioned"],
  "memories": [
    {
      "memoryType": "client_fact | therapist_suggestion | client_intention | emotional_theme | unresolved_topic | between_session_development | correction | ai_observation",
      "content": "Concise factual statement grounded in the transcript.",
      "confidence": "explicit | inferred"
    }
  ]
}`;

  const rawText = await callGeminiJson(apiKey, prompt, 0.2);

  const parsed = JSON.parse(rawText) as Partial<ExtractedMemoryPayload>;
  return {
    summaryText:
      typeof parsed.summaryText === 'string' && parsed.summaryText.trim()
        ? parsed.summaryText.trim()
        : `Session ${sessionNumber} with ${client.name}.`,
    topics: Array.isArray(parsed.topics) ? parsed.topics.map(String) : [],
    unresolved: Array.isArray(parsed.unresolved) ? parsed.unresolved.map(String) : [],
    agreedActions: Array.isArray(parsed.agreedActions) ? parsed.agreedActions.map(String) : [],
    developments: Array.isArray(parsed.developments) ? parsed.developments.map(String) : [],
    memories: Array.isArray(parsed.memories) ? parsed.memories : [],
  };
}

export interface GeneratedScorecard {
  overallImpression: string;
  dimensions: ScorecardDimension[];
  strengths: string[];
  growthAreas: string[];
  nextSessionFocus: string;
}

export async function generateScorecardWithGemini(
  apiKey: string,
  transcript: Array<{ speaker: 'therapist' | 'client'; content: string; turnIndex: number }>,
  client: InternalClientConfig,
  therapist: TherapistProfile | null,
  sessionNumber: number
): Promise<GeneratedScorecard> {
  const formattedTranscript = transcript
    .map((m) => `${m.speaker === 'therapist' ? 'Therapist' : client.name}: ${m.content}`)
    .join('\n');

  const therapistInfo = therapist
    ? `Name: ${therapist.name}, Training Level: ${therapist.trainingLevel || 'Early-career trainee'}, Focus Area: ${therapist.focusArea || 'General counselling practice'}`
    : 'Early-career trainee therapist (guest session)';

  const prompt = `You are a supportive, observant clinical training reflector analysing a simulated practice therapy session.
Provide formative, grounded practice feedback (not a clinical diagnosis or pass/fail exam).

CLIENT PROFILE:
- Name: ${client.name} (${client.age}, ${client.location}, ${client.occupation})
- Presenting Concern: ${client.presentingConcern}
- Personality: ${client.personality.join('; ')}

THERAPIST DETAILS:
- ${therapistInfo}

SESSION NUMBER: ${sessionNumber}

ACTUAL TRANSCRIPT:
${formattedTranscript}

Return a valid JSON object with this exact schema:
{
  "overallImpression": "2-3 sentences of balanced formative feedback tailored to this therapist's level and this specific client.",
  "dimensions": [
    {
      "name": "Active Listening & Reflection",
      "score": 4,
      "observation": "Specific observation grounded in what the therapist actually said."
    },
    {
      "name": "Open-Ended Exploration",
      "score": 4,
      "observation": "Specific observation grounded in the transcript."
    },
    {
      "name": "Pacing & Emotional Attunement",
      "score": 3,
      "observation": "Specific observation grounded in how the therapist handled hesitation or deflection."
    },
    {
      "name": "Continuity & Follow-Up",
      "score": 4,
      "observation": "Specific observation on how the therapist followed threads within or across sessions."
    }
  ],
  "strengths": ["2-3 concrete strengths observed in the transcript"],
  "growthAreas": ["2-3 concrete areas to experiment with next time"],
  "nextSessionFocus": "1-2 sentences suggesting what to pay attention to in the next session with this client."
}

Score each dimension from 1 to 5 (integer). Ground every observation in the actual transcript.`;

  const rawText = await callGeminiJson(apiKey, prompt, 0.3);

  const parsed = JSON.parse(rawText) as Partial<GeneratedScorecard>;
  return {
    overallImpression:
      typeof parsed.overallImpression === 'string' && parsed.overallImpression.trim()
        ? parsed.overallImpression.trim()
        : 'Formative reflection generated from session transcript.',
    dimensions: Array.isArray(parsed.dimensions)
      ? parsed.dimensions.map((d) => ({
          name: String(d.name || 'Dimension'),
          score: Math.min(5, Math.max(1, Number(d.score) || 3)),
          observation: String(d.observation || ''),
        }))
      : [],
    strengths: Array.isArray(parsed.strengths) ? parsed.strengths.map(String) : [],
    growthAreas: Array.isArray(parsed.growthAreas) ? parsed.growthAreas.map(String) : [],
    nextSessionFocus:
      typeof parsed.nextSessionFocus === 'string' ? parsed.nextSessionFocus.trim() : '',
  };
}

export async function generateClientIntroWav(
  apiKey: string,
  introScript: string,
  voiceName: string
): Promise<Uint8Array> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_TTS_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: introScript }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName,
              },
            },
          },
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini TTS failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
    }>;
  };

  const base64Pcm = data.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Pcm) {
    throw new Error('Gemini TTS returned no audio data.');
  }

  const binaryStr = atob(base64Pcm);
  const pcmBytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    pcmBytes[i] = binaryStr.charCodeAt(i);
  }

  return wrapPcm16AsWav(pcmBytes, 24000, 1, 16);
}

function wrapPcm16AsWav(
  pcmData: Uint8Array,
  sampleRate: number,
  channels: number,
  bitsPerSample: number
): Uint8Array {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + pcmData.length, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, pcmData.length, true);

  const wav = new Uint8Array(44 + pcmData.length);
  wav.set(new Uint8Array(header), 0);
  wav.set(pcmData, 44);
  return wav;
}

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

export async function generatePerceptionWithGemini(
  apiKey: string,
  messageText: string,
  clients: InternalClientConfig[],
  therapistPrediction?: string
): Promise<{
  interpretations: PerceptionInterpretation[];
  learningFeedback: string;
}> {
  const personaDescriptions = clients
    .map(
      (c) =>
        `- id: "${c.id}", name: "${c.name}", age: ${c.age}, occupation: "${c.occupation}", personality: [${c.personality.join('; ')}], communicationStyle: "${c.communicationStyle}", textStyle: "${c.textStyle.punctuationPattern} | ${c.textStyle.emotionalMarkers}"`
    )
    .join('\n');

  const predictionBlock = therapistPrediction?.trim()
    ? `\nThe trainee therapist predicted: "${therapistPrediction.trim()}". Provide brief, constructive learning feedback comparing their prediction to the simulated possibilities.`
    : '\nProvide a concise learning takeaway about how phrasing, punctuation, and client history shape written perception.';

  const prompt = `You are a clinical communication educator running the Message Perception Lab.
Analyse how the following written therapist message could be perceived differently by these simulated client personas.
Present interpretations strictly as simulated possibilities—never as objective clinical truths.

MESSAGE TO ANALYSE:
"${messageText}"

SELECTED CLIENT PERSONAS:
${personaDescriptions}
${predictionBlock}

Return a valid JSON object matching this exact schema:
{
  "interpretations": [
    {
      "clientId": "exact client id from list",
      "clientName": "exact client name",
      "perceivedTone": "2-4 word tone label",
      "interpretation": "1-2 sentences written from how this client might internally read the message.",
      "emotionalReaction": "1 sentence describing their likely emotional shift or urge.",
      "whyPerceivedThisWay": "1-2 sentences tying this reaction to the persona's background and text sensitivity.",
      "influencingTokens": ["specific words or punctuation marks from the message that triggered this reading"],
      "alternativeWording": "A warmer or clearer alternative message tailored to this client.",
      "learningNote": "1 concise sentence takeaway for the therapist."
    }
  ],
  "learningFeedback": "2-3 sentences of overall educational reflection."
}`;

  const rawText = await callGeminiJson(apiKey, prompt, 0.3);
  const parsed = JSON.parse(rawText) as {
    interpretations?: PerceptionInterpretation[];
    learningFeedback?: string;
  };

  const interpretations = Array.isArray(parsed.interpretations)
    ? parsed.interpretations.map((item) => ({
        clientId: String(item.clientId || ''),
        clientName: String(item.clientName || ''),
        perceivedTone: String(item.perceivedTone || 'Uncertain'),
        interpretation: String(item.interpretation || ''),
        emotionalReaction: String(item.emotionalReaction || ''),
        whyPerceivedThisWay: String(item.whyPerceivedThisWay || ''),
        influencingTokens: Array.isArray(item.influencingTokens)
          ? item.influencingTokens.map(String)
          : [],
        alternativeWording: String(item.alternativeWording || ''),
        learningNote: String(item.learningNote || ''),
      }))
    : [];

  return {
    interpretations,
    learningFeedback:
      typeof parsed.learningFeedback === 'string' && parsed.learningFeedback.trim()
        ? parsed.learningFeedback.trim()
        : 'Simulated interpretations highlight how punctuation and brevity can feel supportive to one client and abrupt to another.',
  };
}
