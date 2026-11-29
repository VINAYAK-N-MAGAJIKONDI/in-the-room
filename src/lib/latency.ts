import type { LatencySample, LatencySummary } from '../../shared/types';

export function summarizeLatency(samples: LatencySample[]): LatencySummary | null {
  if (samples.length === 0) return null;

  const v2v = samples
    .map((s) => s.voiceToVoiceMs)
    .filter((v): v is number => typeof v === 'number' && v >= 0)
    .sort((a, b) => a - b);

  if (v2v.length < 2) {
    return {
      sampleCount: samples.length,
      samples,
      avgVoiceToVoiceMs: null,
      medianVoiceToVoiceMs: null,
      p90VoiceToVoiceMs: null,
    };
  }

  const sum = v2v.reduce((acc, n) => acc + n, 0);
  const avg = Math.round(sum / v2v.length);
  const mid = Math.floor(v2v.length / 2);
  const median =
    v2v.length % 2 === 0 ? Math.round((v2v[mid - 1] + v2v[mid]) / 2) : v2v[mid];
  const p90Idx = Math.min(v2v.length - 1, Math.floor(v2v.length * 0.9));

  return {
    sampleCount: samples.length,
    samples,
    avgVoiceToVoiceMs: avg,
    medianVoiceToVoiceMs: median,
    p90VoiceToVoiceMs: v2v[p90Idx],
  };
}
