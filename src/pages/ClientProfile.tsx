import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Lock,
  MessageSquareText,
  Mic,
  Play,
  Square,
  Volume2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  ClientProfile as ClientProfileType,
  PublicAppConfig,
  SessionMode,
  SessionRecord,
  TherapistProfile,
} from '../../shared/types';

interface ClientProfileProps {
  client: ClientProfileType;
  sessions: SessionRecord[];
  config: PublicAppConfig | null;
  therapist: TherapistProfile | null;
  starting: boolean;
  onBack: () => void;
  onRequireSignIn: () => void;
  onStartSession: (mode: SessionMode) => void;
  onReviewSession: (sessionId: string) => void;
}

export function ClientProfile({
  client,
  sessions,
  config,
  therapist,
  starting,
  onBack,
  onRequireSignIn,
  onStartSession,
  onReviewSession,
}: ClientProfileProps) {
  const [introState, setIntroState] = useState<'idle' | 'playing' | 'error'>('idle');
  const [introError, setIntroError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  async function toggleIntroAudio() {
    if (introState === 'playing' && audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setIntroState('idle');
      return;
    }

    setIntroError(null);
    try {
      const audio = new Audio(`/audio/${encodeURIComponent(client.id)}-intro.wav`);
      audioRef.current = audio;
      audio.onended = () => setIntroState('idle');
      audio.onerror = () => {
        setIntroState('error');
        setIntroError('Could not play pre-recorded voice introduction.');
      };
      await audio.play();
      setIntroState('playing');
    } catch (err) {
      setIntroState('error');
      setIntroError(err instanceof Error ? err.message : 'Voice introduction unavailable.');
    }
  }

  const nextSessionNumber =
    sessions.length > 0 ? Math.max(...sessions.map((s) => s.sessionNumber)) + 1 : 1;

  return (
    <div className="min-h-screen bg-[#FDF8F5] text-[#1C1B19]">
      {/* Shared App Shell Header */}
      <header className="border-b border-[#DEC0B8] bg-[#F8F3EF] px-6">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-bold text-[#57423C] transition-colors hover:text-[#973311]"
          >
            <ArrowLeft className="h-4 w-4" />
            Practice Desk
          </button>
          <span className="font-mono-editorial text-xs uppercase tracking-wider text-[#57423C]">
            {therapist ? `${therapist.name} · SUPERVISION` : 'GUEST PREVIEW'}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            <section className="rounded-md border border-[#DEC0B8] bg-white p-8">
              <div className="grid gap-6 border-b border-[#DEC0B8] pb-6 sm:grid-cols-12 sm:items-start">
                <div className="mx-auto w-44 sm:col-span-4 sm:w-full">
                  <img
                    src={client.imageUrl}
                    alt={`${client.name} portrait`}
                    className="aspect-[3/4] w-full rounded-sm object-cover object-top"
                  />
                </div>
                <div className="sm:col-span-8">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-editorial text-xs uppercase tracking-widest text-[#973311]">
                      AI Client Profile
                    </span>
                    <span className="font-mono-editorial text-xs text-[#005C7A]">
                      {therapist ? `${sessions.length} SESSIONS LOGGED` : 'INTRO PREVIEW'}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
                    <h1 className="font-serif-editorial text-4xl text-[#1C1B19]">{client.name}</h1>
                    <span className="font-mono-editorial text-xs text-[#57423C]">
                      {client.age} · {client.location.toUpperCase()} · {client.occupation.toUpperCase()}
                    </span>
                  </div>

                  <p className="mt-3 text-base text-[#57423C]">{client.presentingConcern}</p>

                  {/* Pre-recorded Voice Introduction (voice clients) or Sample Text (text-only clients) */}
                  {client.preferredModality === 'text' ? (
                    <div className="mt-5 rounded border border-[#1D5C63]/30 bg-[#E2F0F1]/40 p-3.5 text-xs">
                      <span className="font-mono-editorial text-[10px] font-bold uppercase tracking-wider text-[#1D5C63]">
                        Text-Only Client · Sample Message
                      </span>
                      <p className="mt-1 italic text-[#171614]">
                        &ldquo;{client.textStyle.sampleText}&rdquo;
                      </p>
                    </div>
                  ) : (
                    <div className="mt-5 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={toggleIntroAudio}
                        className="inline-flex items-center gap-2 rounded-full border border-[#8B716A] bg-[#FDF8F5] px-4 py-2 text-xs font-bold text-[#1C1B19] transition-colors hover:border-[#973311] hover:text-[#973311]"
                      >
                        {introState === 'playing' ? (
                          <Square className="h-3.5 w-3.5 text-[#B84A27]" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5 text-[#973311]" />
                        )}
                        {introState === 'playing'
                          ? `Stop ${client.name}'s Intro`
                          : `Hear ${client.name}'s Introduction`}
                      </button>
                      {introError && <span className="text-xs text-[#BA1A1A]">{introError}</span>}
                    </div>
                  )}
                </div>
              </div>

              <h2 className="mt-6 font-serif-editorial text-xl text-[#1C1B19]">Background</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#57423C]">{client.background}</p>

              <h3 className="font-mono-editorial mt-6 text-xs uppercase tracking-wider text-[#57423C]">
                Communication Style & Personality
              </h3>
              <ul className="mt-2.5 space-y-1.5 text-sm text-[#1C1B19]">
                {client.personality.map((trait) => (
                  <li key={trait} className="flex items-start gap-2.5">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#B84A27]" />
                    <span>{trait}</span>
                  </li>
                ))}
              </ul>

              <h3 className="font-mono-editorial mt-6 text-xs uppercase tracking-wider text-[#57423C]">
                Areas That May Emerge
              </h3>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {client.potentialAreas.map((area) => (
                  <span
                    key={area}
                    className="rounded-sm border border-[#DEC0B8] bg-[#F2EDE9] px-2.5 py-1 text-xs font-bold text-[#57423C]"
                  >
                    {area}
                  </span>
                ))}
              </div>
            </section>

            {therapist && (
              <section className="rounded-md border border-[#DEC0B8] bg-white p-8">
                <div className="flex items-center justify-between">
                  <h2 className="font-serif-editorial text-2xl text-[#1C1B19]">
                    Previous Session History
                  </h2>
                  <span className="font-mono-editorial text-xs text-[#57423C]">
                    CARRIED FORWARD
                  </span>
                </div>

                {sessions.length === 0 ? (
                  <p className="mt-3 text-sm text-[#57423C]">
                    No sessions recorded yet. Session 1 will establish your initial conversation.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-[#DEC0B8] border-b border-t border-[#DEC0B8]">
                    {sessions.map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono-editorial text-xs font-medium text-[#973311]">
                              SESSION {String(s.sessionNumber).padStart(2, '0')}
                            </span>
                            {s.memoryStatus === 'completed' && (
                              <span className="inline-flex items-center gap-1 text-xs text-[#005C7A]">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Memory & scorecard saved
                              </span>
                            )}
                            {s.memoryStatus === 'failed' && (
                              <span className="inline-flex items-center gap-1 text-xs text-[#BA1A1A]">
                                <AlertCircle className="h-3.5 w-3.5" />
                                Processing failed
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex items-center gap-4 text-xs text-[#57423C]">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              {new Date(s.startedAt).toLocaleString()}
                            </span>
                            {s.durationSeconds !== null && (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {Math.floor(s.durationSeconds / 60)}m {s.durationSeconds % 60}s
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onReviewSession(s.id)}
                          className="rounded-full border border-[#8B716A] px-4 py-1.5 text-xs font-bold text-[#1C1B19] transition-colors hover:border-[#973311] hover:text-[#973311]"
                        >
                          Review
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>

          <aside className="space-y-4 lg:col-span-4">
            <div className="rounded-md border border-[#DEC0B8] bg-[#F8F3EF] p-6">
              <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#973311]">
                Next Meeting
              </p>
              <h2 className="mt-1 font-serif-editorial text-2xl text-[#1C1B19]">
                {therapist ? `Session ${String(nextSessionNumber).padStart(2, '0')}` : 'Sign In Required'}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#57423C]">
                {!therapist
                  ? `You can listen to ${client.name}'s pre-recorded introduction. Sign in as a therapist to start a live session and maintain your own session history.`
                  : nextSessionNumber === 1
                    ? `${client.name} is meeting you for the first time.`
                    : `${client.name} will load relevant memories from your previous ${
                        nextSessionNumber - 1
                      } ${nextSessionNumber - 1 === 1 ? 'session' : 'sessions'}.`}
              </p>

              {therapist ? (
                <div className="mt-5 space-y-3">
                  {client.preferredModality !== 'text' && (
                    <div className="rounded border border-[#DDD5CC] bg-white p-3.5 text-xs">
                      <div className="flex items-center justify-between font-bold text-[#171614]">
                        <span className="inline-flex items-center gap-1.5">
                          <Mic className="h-3.5 w-3.5 text-[#9A3B1B]" />
                          Voice Session Only
                        </span>
                        <span className="font-mono-editorial text-[10px] text-[#5A4F48]">
                          60 MIN MAX
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#5A4F48]">
                        Practise spoken pacing, silence, and emotional attunement in real time.
                      </p>
                      <button
                        type="button"
                        disabled={starting || !config?.deepgramConfigured}
                        onClick={() => onStartSession('deepgram')}
                        className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[#9A3B1B] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#7E2E13] disabled:opacity-60"
                      >
                        <Play className="h-3.5 w-3.5" />
                        {starting
                          ? 'Preparing...'
                          : `Begin Voice Session ${String(nextSessionNumber).padStart(2, '0')}`}
                      </button>
                    </div>
                  )}

                  {client.preferredModality !== 'voice' && (
                    <div className="rounded border border-[#DDD5CC] bg-white p-3.5 text-xs">
                      <div className="flex items-center justify-between font-bold text-[#171614]">
                        <span className="inline-flex items-center gap-1.5">
                          <MessageSquareText className="h-3.5 w-3.5 text-[#1D5C63]" />
                          Text Session Only
                        </span>
                        <span className="font-mono-editorial text-[10px] text-[#1D5C63]">
                          CHAT
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#5A4F48]">
                        Practise written warmth, tone sensitivity, and pacing with shared memory.
                      </p>
                      <button
                        type="button"
                        disabled={starting || !config?.aiGatewayConfigured}
                        onClick={() => onStartSession('text')}
                        className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-[#1D5C63] bg-[#E2F0F1]/50 px-4 py-2.5 text-xs font-bold text-[#1D5C63] transition-colors hover:bg-[#1D5C63] hover:text-white disabled:opacity-60"
                      >
                        <MessageSquareText className="h-3.5 w-3.5" />
                        {starting
                          ? 'Preparing...'
                          : `Begin Text Session ${String(nextSessionNumber).padStart(2, '0')}`}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onRequireSignIn}
                  className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-[#973311] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#B84A27]"
                >
                  <Lock className="h-4 w-4" />
                  Sign In to Start Session
                </button>
              )}
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
