export async function transcribeWithDeepgram(
  apiKey: string,
  audioBuffer: ArrayBuffer,
  mimeType: string
): Promise<string> {
  const res = await fetch(
    'https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true&language=en',
    {
      method: 'POST',
      headers: {
        Authorization: `Token ${apiKey}`,
        'Content-Type': mimeType || 'audio/webm',
      },
      body: audioBuffer,
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Deepgram STT failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    results?: {
      channels?: Array<{
        alternatives?: Array<{ transcript?: string }>;
      }>;
    };
  };

  return data.results?.channels?.[0]?.alternatives?.[0]?.transcript?.trim() || '';
}

export async function synthesizeFluxWithDeepgram(
  apiKey: string,
  text: string,
  model = 'flux-priya-en'
): Promise<string> {
  const res = await fetch(
    `https://api.deepgram.com/v2/speak?model=${encodeURIComponent(model)}&encoding=linear16&container=wav&sample_rate=24000`,
    {
      method: 'POST',
      headers: {
        Authorization: `Token ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Deepgram Flux TTS failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const buf = new Uint8Array(await res.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < buf.length; i += chunkSize) {
    binary += String.fromCharCode(...buf.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
