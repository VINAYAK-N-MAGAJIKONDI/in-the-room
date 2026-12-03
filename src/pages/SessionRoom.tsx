import { AlertTriangle, FileText, Link2, Mic, MicOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { BRAND } from '../../shared/brand';
import type {
  ClientProfile,
  LatencySample,
  PublicAppConfig,
  SessionRecord,
  TranscriptMessage,
} from '../../shared/types';
import { VoiceOrb, type VoiceOrbState } from '../components/VoiceOrb';
import { appendTranscriptMessage, endSession, processSessionMemory } from '../lib/api';
import { summarizeLatency } from '../lib/latency';
import { getWorkspaceId } from '../lib/workspace';

interface SessionRoomProps {
  client: ClientProfile;
  session: SessionRecord;
  systemPrompt: string;
  firstMessage: string;
  loadedMemoryCount: number;
  config: PublicAppConfig | null;
  onSessionEnded: (sessionId: string) => void;
}

type RoomState = 'connecting' | 'ready' | 'processing' | 'client_speaking' | 'error';

export function SessionRoom({
  client,
  session,
  loadedMemoryCount,
  onSessionEnded,
}: SessionRoomProps) {
  const [roomState, setRoomState] = useState<RoomState>('connecting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [muted, setMuted] = useState(false);
  const [ending, setEnding] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [messages, setMessages] = useState<TranscriptMessage[]>([]);
  const [latencySamples, setLatencySamples] = useState<LatencySample[]>([]);

  const messagesRef = useRef<TranscriptMessage[]>([]);
  const mutedRef = useRef(false);
  const dgWsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const clientAmplitudeRef = useRef<number>(0);
  const nextPlayTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const speechEndTimestampRef = useRef<number | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const maxDurationSec = session.maxDurationSeconds || 3600;
  const deadlineMs = session.hardDeadlineAt
    ? Date.parse(session.hardDeadlineAt)
    : (Date.parse(session.startedAt) || Date.now()) + maxDurationSec * 1000;
  const [remainingSec, setRemainingSec] = useState(() =>
    Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000))
  );
  const autoEndedRef = useRef(false);

  useEffect(() => {
    const startMs = Date.parse(session.startedAt) || Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      setElapsedSec(Math.max(0, Math.floor((now - startMs) / 1000)));
      const rem = Math.max(0, Math.ceil((deadlineMs - now) / 1000));
      setRemainingSec(rem);
      if (rem <= 0 && !autoEndedRef.current) {
        autoEndedRef.current = true;
        void handleEndSession('time_limit');
      }
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.id, deadlineMs]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && document.activeElement?.tagName !== 'BUTTON') {
        e.preventDefault();
        toggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function appendUniqueTranscript(speaker: 'therapist' | 'client', text: string) {
    const incoming = text.trim();
    if (!incoming) return;
    const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const incomingNorm = normalize(incoming);
    const recentSameSpeaker = messagesRef.current
      .slice(-3)
      .some((prev) => prev.speaker === speaker && normalize(prev.content) === incomingNorm);

    if (recentSameSpeaker) return;

    const turnIndex = messagesRef.current.length;
    const newMsg: TranscriptMessage = {
      id: crypto.randomUUID(),
      sessionId: session.id,
      speaker,
      content: incoming,
      turnIndex,
      createdAt: new Date().toISOString(),
    };
    messagesRef.current = [...messagesRef.current, newMsg];
    setMessages(messagesRef.current);
    void appendTranscriptMessage(session.id, speaker, incoming, turnIndex);
  }

  // Deepgram Live Voice Agent WebSocket Pipeline (all clients)
  useEffect(() => {
    let cancelled = false;
    let processor: ScriptProcessorNode | null = null;
    let keepAliveTimer: number | null = null;
    let amplitudeRafId: number | null = null;

    function stopAgentPlayback() {
      for (const src of activeSourcesRef.current) {
        try {
          src.stop();
        } catch {
          // ignore
        }
      }
      activeSourcesRef.current = [];
      clientAmplitudeRef.current = 0;
      if (audioCtxRef.current) {
        nextPlayTimeRef.current = audioCtxRef.current.currentTime;
      }
    }

    function schedulePcmPlayback(arrayBuffer: ArrayBuffer) {
      const ctx = audioCtxRef.current;
      if (!ctx) return;

      const int16 = new Int16Array(arrayBuffer);
      if (int16.length === 0) return;

      const float32 = new Float32Array(int16.length);
      for (let i = 0; i < int16.length; i++) {
        float32[i] = int16[i] / 32768;
      }

      const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
      audioBuffer.copyToChannel(float32, 0);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      if (analyserRef.current) {
        source.connect(analyserRef.current);
      } else {
        source.connect(ctx.destination);
      }

      const now = ctx.currentTime;
      const startAt = Math.max(now, nextPlayTimeRef.current);
      source.start(startAt);
      nextPlayTimeRef.current = startAt + audioBuffer.duration;

      activeSourcesRef.current.push(source);
      source.onended = () => {
        activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
        if (activeSourcesRef.current.length === 0) {
          clientAmplitudeRef.current = 0;
        }
      };
    }

    async function connectDeepgramAgent() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            sampleRate: 24000,
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        micStreamRef.current = stream;

        const ctx = new AudioContext({ sampleRate: 24000 });
        audioCtxRef.current = ctx;
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.65;
        analyser.connect(ctx.destination);
        analyserRef.current = analyser;

        const timeDomainBuf = new Float32Array(analyser.fftSize);
        const sampleAmplitude = () => {
          if (cancelled) return;
          if (activeSourcesRef.current.length > 0 && analyserRef.current) {
            analyserRef.current.getFloatTimeDomainData(timeDomainBuf);
            let sumSq = 0;
            for (let i = 0; i < timeDomainBuf.length; i++) {
              const v = timeDomainBuf[i];
              sumSq += v * v;
            }
            const rms = Math.sqrt(sumSq / timeDomainBuf.length);
            // Normalize speech RMS into [0..1]; silence below 0.008 settles to 0
            clientAmplitudeRef.current = Math.min(1, Math.max(0, (rms - 0.008) / 0.18));
          } else {
            clientAmplitudeRef.current = 0;
          }
          amplitudeRafId = requestAnimationFrame(sampleAmplitude);
        };
        amplitudeRafId = requestAnimationFrame(sampleAmplitude);

        const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${wsProto}//${window.location.host}/api/sessions/${encodeURIComponent(
          session.id
        )}/deepgram-agent?workspaceId=${encodeURIComponent(getWorkspaceId())}`;

        const ws = new WebSocket(wsUrl);
        ws.binaryType = 'arraybuffer';
        dgWsRef.current = ws;

        ws.onopen = () => {
          if (cancelled) return;
          setRoomState('ready');
          setErrorMsg(null);

          const source = ctx.createMediaStreamSource(stream);
          processor = ctx.createScriptProcessor(4096, 1, 1);
          processor.onaudioprocess = (e) => {
            if (mutedRef.current || ws.readyState !== WebSocket.OPEN) return;
            const input = e.inputBuffer.getChannelData(0);
            const pcm = new Int16Array(input.length);
            for (let i = 0; i < input.length; i++) {
              const s = Math.max(-1, Math.min(1, input[i]));
              pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
            }
            ws.send(pcm.buffer);
          };
          source.connect(processor);
          const silentGain = ctx.createGain();
          silentGain.gain.value = 0;
          processor.connect(silentGain);
          silentGain.connect(ctx.destination);

          keepAliveTimer = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'KeepAlive' }));
            }
          }, 5000);
        };

        ws.onmessage = (event) => {
          if (cancelled) return;
          if (event.data instanceof ArrayBuffer) {
            setRoomState('client_speaking');
            if (speechEndTimestampRef.current) {
              const v2v = Math.round(performance.now() - speechEndTimestampRef.current);
              speechEndTimestampRef.current = null;
              setLatencySamples((prev) => [
                ...prev,
                { turnIndex: prev.length + 1, voiceToVoiceMs: v2v, source: 'server' },
              ]);
            }
            schedulePcmPlayback(event.data);
            return;
          }

          try {
            const msg = JSON.parse(String(event.data)) as {
              type?: string;
              role?: string;
              content?: string;
              description?: string;
            };
            if (msg.type === 'UserStartedSpeaking') {
              stopAgentPlayback();
              setRoomState('ready');
            } else if (msg.type === 'AgentThinking') {
              speechEndTimestampRef.current = performance.now();
              setRoomState('processing');
            } else if (msg.type === 'AgentStartedSpeaking') {
              setRoomState('client_speaking');
            } else if (msg.type === 'AgentAudioDone') {
              const remainingMs = audioCtxRef.current
                ? Math.max(0, (nextPlayTimeRef.current - audioCtxRef.current.currentTime) * 1000)
                : 0;
              window.setTimeout(() => {
                if (!cancelled) setRoomState('ready');
              }, remainingMs);
            } else if (msg.type === 'ConversationText' && msg.content) {
              const speaker = msg.role === 'user' ? 'therapist' : 'client';
              appendUniqueTranscript(speaker, msg.content);
            } else if (msg.type === 'SessionTimeLimit') {
              if (!autoEndedRef.current) {
                autoEndedRef.current = true;
                void handleEndSession('time_limit');
              }
            } else if (msg.type === 'Error') {
              setRoomState('error');
              setErrorMsg(msg.description || 'Live voice session error.');
            }
          } catch {
            // ignore non-JSON text frames
          }
        };

        ws.onerror = () => {
          if (!cancelled) {
            setRoomState('error');
            setErrorMsg('Live voice connection error.');
          }
        };

        ws.onclose = (ev) => {
          if (!cancelled && ev.code !== 1000) {
            setRoomState('error');
            setErrorMsg(ev.reason || `Live voice connection closed (${ev.code}).`);
          }
        };
      } catch {
        if (!cancelled) {
          setRoomState('error');
          setErrorMsg('Microphone permission denied or unavailable.');
        }
      }
    }

    void connectDeepgramAgent();

    return () => {
      cancelled = true;
      if (amplitudeRafId !== null) cancelAnimationFrame(amplitudeRafId);
      if (keepAliveTimer !== null) window.clearInterval(keepAliveTimer);
      processor?.disconnect();
      analyserRef.current?.disconnect();
      analyserRef.current = null;
      stopAgentPlayback();
      dgWsRef.current?.close(1000, 'Session ended');
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      void audioCtxRef.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.id]);

  function toggleMute() {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (micStreamRef.current) {
      micStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
  }

  async function handleEndSession(terminatedReason?: string) {
    if (ending) return;
    setEnding(true);
    try {
      for (const src of activeSourcesRef.current) {
        try {
          src.stop();
        } catch {
          // ignore
        }
      }
      activeSourcesRef.current = [];
      clientAmplitudeRef.current = 0;
      dgWsRef.current?.close(1000, terminatedReason === 'time_limit' ? 'Time limit reached' : 'Session ended');
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      const summary = summarizeLatency(latencySamples);
      await endSession(session.id, elapsedSec, summary, terminatedReason || null);
      void processSessionMemory(session.id).catch(() => {});
      onSessionEnded(session.id);
    } catch (err) {
      setEnding(false);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to end session cleanly.');
    }
  }

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');
  const remMins = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const remSecs = String(remainingSec % 60).padStart(2, '0');
  const latencySummary = summarizeLatency(latencySamples);

  const orbState: VoiceOrbState =
    roomState === 'client_speaking'
      ? 'speaking'
      : roomState === 'processing'
        ? 'thinking'
        : roomState === 'ready'
          ? 'listening'
          : 'idle';

  const sessionNumberPadded = String(session.sessionNumber).padStart(2, '0');
  const sessionContextLabel =
    session.sessionNumber > 1
      ? `SESSION ${sessionNumberPadded} · CONTINUING CONVERSATION`
      : `SESSION ${sessionNumberPadded} · FIRST CONVERSATION`;

  const statusLine =
    roomState === 'connecting'
      ? `Connecting to ${client.name}...`
      : roomState === 'ready'
        ? `${client.name} is listening...`
        : roomState === 'processing'
          ? `${client.name} is thinking...`
          : roomState === 'client_speaking'
            ? `${client.name} is speaking...`
            : 'Connection paused';

  return (
    <div className="flex min-h-screen flex-col bg-[#141311] text-[#E6E2DE]">
      <header className="flex h-14 items-center justify-between border-b border-[#57423C]/50 bg-[#0F0E0C] px-4 sm:h-16 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="h-2 w-2 shrink-0 rounded-full bg-[#B84A27]" aria-hidden="true" />
          <span className="font-serif-editorial truncate text-base text-[#E6E2DE] sm:text-lg">
            {BRAND.name}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
          <div
            title="Elapsed / Remaining (60-minute hard limit)"
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1 ${
              remainingSec <= 60
                ? 'border-[#FFB4AB] bg-[#93000A]/50 text-[#FFB4AB]'
                : remainingSec <= 300
                  ? 'border-[#FFB59F]/60 bg-[#3B1F16] text-[#FFB59F]'
                  : 'border-[#57423C]/70 bg-[#1C1B19] text-[#E6E2DE]'
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#B84A27]" aria-hidden="true" />
            <span className="font-mono-editorial text-xs tabular-nums">
              {mins}:{secs} <span className="hidden opacity-70 sm:inline">/ {remMins}:{remSecs} left</span>
            </span>
          </div>
          <button
            type="button"
            disabled={ending}
            onClick={() => void handleEndSession()}
            className="rounded-full bg-[#B84A27] px-3.5 py-1.5 text-xs font-bold text-[#FFECE7] transition-colors hover:bg-[#973311] disabled:opacity-60 sm:px-5 sm:py-2"
          >
            {ending ? 'Saving...' : 'End session'}
          </button>
        </div>
      </header>

      {remainingSec <= 300 && remainingSec > 0 && (
        <div
          role="status"
          className={`border-b px-4 py-2 text-center text-xs font-bold ${
            remainingSec <= 60
              ? 'border-[#FFB4AB]/40 bg-[#93000A]/70 text-[#FFDAD6]'
              : 'border-[#FFB59F]/30 bg-[#3B1F16] text-[#FFB59F]'
          }`}
        >
          {remainingSec <= 60
            ? `Final minute remaining (${remSecs}s) — voice session will automatically end at the 60-minute limit.`
            : `${Math.ceil(remainingSec / 60)} minutes remaining in this 60-minute voice session — begin wrapping up.`}
        </div>
      )}

      <main className={`grid flex-1 grid-cols-1 ${showTranscript ? 'lg:grid-cols-12' : ''}`}>
        <section
          className={`flex flex-col items-center justify-between px-5 py-8 sm:px-8 sm:py-10 ${
            showTranscript ? 'lg:col-span-6 lg:border-r lg:border-[#57423C]/50' : ''
          }`}
        >
          {/* Top identity */}
          <div className="text-center">
            <p className="font-mono-editorial text-xs uppercase tracking-[0.22em] text-[#FFB59F]">
              {client.name}
            </p>
            <p className="font-mono-editorial mt-1.5 text-[11px] uppercase tracking-widest text-[#A68B83]">
              {sessionContextLabel}
            </p>
          </div>

          {/* Spacious VoiceOrb focal point */}
          <div className="my-6 flex flex-col items-center text-center">
            <VoiceOrb
              state={orbState}
              clientName={client.name}
              amplitudeRef={clientAmplitudeRef}
            />

            <p
              aria-live="polite"
              className="font-serif-editorial mt-4 text-xl text-[#FDF8F5] sm:text-2xl"
            >
              {statusLine}
            </p>
            <p className="mt-1.5 text-xs text-[#A68B83]">
              {muted
                ? 'Microphone muted · Press Space to unmute'
                : roomState === 'client_speaking'
                  ? 'Speak naturally anytime to respond'
                  : 'Live voice · Space to mute'}
            </p>

            {errorMsg && (
              <div
                role="alert"
                className="mt-5 flex max-w-md items-center gap-2 rounded border border-[#FFB4AB]/40 bg-[#93000A]/40 px-3.5 py-2 text-xs text-[#FFB4AB]"
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {latencySummary && (
              <div className="font-mono-editorial mt-4 flex flex-wrap justify-center gap-3 text-[11px] text-[#A68B83]">
                <span>TURNS: {latencySummary.sampleCount}</span>
                {latencySummary.avgVoiceToVoiceMs !== null && (
                  <span>AVG V2V: {latencySummary.avgVoiceToVoiceMs}ms</span>
                )}
              </div>
            )}
          </div>

          {/* Bottom restrained controls */}
          <div className="flex w-full max-w-xl flex-wrap items-center justify-center gap-3 rounded-full border border-[#57423C]/60 bg-[#1C1B19] px-4 py-2.5 sm:justify-between sm:px-5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
                className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                  muted
                    ? 'border-[#FFB4AB] bg-[#93000A]/50 text-[#FFB4AB]'
                    : 'border-[#57423C] bg-[#2B2A28] text-[#E6E2DE] hover:border-[#FFB59F]'
                }`}
              >
                {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <span className="text-xs text-[#DEC0B8]">
                {muted ? 'Mic muted' : 'Mic active'}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowTranscript((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  showTranscript
                    ? 'border-[#FFB59F]/60 bg-[#2B2A28] text-[#FFB59F]'
                    : 'border-[#57423C] text-[#DEC0B8] hover:border-[#FFB59F] hover:text-[#E6E2DE]'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                {showTranscript ? 'Hide transcript' : `Transcript (${messages.length})`}
              </button>
            </div>
          </div>
        </section>

        {/* Optional Live Transcript Panel (hidden by default to keep session voice-first) */}
        {showTranscript && (
          <section className="flex flex-col justify-between gap-6 border-t border-[#57423C]/50 bg-[#141311] p-5 sm:p-8 lg:col-span-6 lg:border-t-0">
            <div className="flex items-center justify-between border-b border-[#57423C]/60 pb-4">
              <span className="border-b-2 border-[#B84A27] pb-2 text-xs font-bold text-[#E6E2DE]">
                Live Transcript ({messages.length} turns)
              </span>
              <span className="font-mono-editorial text-xs text-[#7DD1FA]">
                {loadedMemoryCount > 0 ? `${loadedMemoryCount} MEMORIES LINKED` : 'SESSION 01 INTAKE'}
              </span>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto pr-2" style={{ maxHeight: '520px' }}>
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={
                    msg.speaker === 'client'
                      ? 'rounded-r-md border-l-2 border-[#B84A27] bg-[#1C1B19] p-4'
                      : 'px-1'
                  }
                >
                  <div className="font-mono-editorial mb-1.5 flex items-center justify-between text-[11px]">
                    <span
                      className={
                        msg.speaker === 'therapist' ? 'text-[#FFB59F]' : 'text-[#A68B83]'
                      }
                    >
                      {msg.speaker === 'therapist'
                        ? 'YOU (THERAPIST)'
                        : client.name.toUpperCase()}
                    </span>
                    <span className="text-[#A68B83]">TURN {msg.turnIndex + 1}</span>
                  </div>
                  <p
                    className={
                      msg.speaker === 'client'
                        ? 'font-serif-editorial text-lg leading-relaxed text-[#E6E2DE]'
                        : 'text-base leading-relaxed text-[#DEC0B8]'
                    }
                  >
                    {msg.content}
                  </p>
                </div>
              ))}
              <div ref={transcriptEndRef} />
            </div>

            <div className="flex items-center justify-between rounded-md border border-[#57423C]/60 bg-[#1C1B19] px-4 py-3 text-xs text-[#DEC0B8]">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-[#7DD1FA]" />
                <span>
                  {loadedMemoryCount > 0
                    ? `Carrying ${loadedMemoryCount} memory threads from earlier sessions`
                    : 'First meeting — transcript is recorded for future continuity'}
                </span>
              </div>
              <span className="font-mono-editorial text-[11px] text-[#A68B83]">AUTO-SAVED</span>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
