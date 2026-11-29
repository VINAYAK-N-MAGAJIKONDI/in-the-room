import {
  ArrowRight,
  BrainCircuit,
  LogIn,
  LogOut,
  Mic,
  RotateCcw,
  ShieldCheck,
  Square,
  UserCheck,
  Volume2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ClientSummaryCard, PublicAppConfig, TherapistProfile } from '../../shared/types';
import { OnboardingModal } from '../components/OnboardingModal';
import {
  THERAPIST_JOURNEY_STAGES,
  THREE_SESSION_CONTINUITY,
  USE_CASE_CATEGORIES,
} from '../data/landingContent';
import { signInWithGoogle } from '../lib/api';

interface PracticeDeskProps {
  clients: ClientSummaryCard[];
  config: PublicAppConfig | null;
  therapist: TherapistProfile | null;
  loading: boolean;
  onSelectClient: (clientId: string) => void;
  onOpenInspector: () => void;
  onResetWorkspace: () => void;
  onAuthenticated: (therapist: TherapistProfile, workspaceId: string) => void;
  onSignOut: () => void;
}

export function PracticeDesk({
  clients,
  config,
  therapist,
  loading,
  onSelectClient,
  onOpenInspector,
  onResetWorkspace,
  onAuthenticated,
  onSignOut,
}: PracticeDeskProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'login' | 'register'>('register');
  const [authError, setAuthError] = useState<string | null>(null);
  const [playingClientId, setPlayingClientId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  useEffect(() => {
    if (!config?.googleClientId || therapist || !googleBtnRef.current) return;

    const scriptId = 'google-gsi-script';
    const renderBtn = () => {
      const g = (window as unknown as {
        google?: {
          accounts: {
            id: {
              initialize: (opts: {
                client_id: string;
                callback: (resp: { credential?: string }) => void;
              }) => void;
              renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
            };
          };
        };
      }).google;

      if (!g || !googleBtnRef.current) return;
      g.accounts.id.initialize({
        client_id: config.googleClientId!,
        callback: async (resp) => {
          if (!resp.credential) return;
          try {
            const res = await signInWithGoogle(resp.credential);
            onAuthenticated(res.therapist, res.workspaceId);
          } catch (err) {
            setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
          }
        },
      });
      g.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'medium',
        text: 'signin_with',
      });
    };

    if (document.getElementById(scriptId)) {
      renderBtn();
      return;
    }

    const script = document.createElement('script');
    script.id = scriptId;
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = renderBtn;
    document.head.appendChild(script);
  }, [config?.googleClientId, therapist, onAuthenticated]);

  async function toggleCardIntro(clientId: string) {
    if (playingClientId === clientId && audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setPlayingClientId(null);
      return;
    }

    audioRef.current?.pause();
    const audio = new Audio(`/audio/${encodeURIComponent(clientId)}-intro.wav`);
    audioRef.current = audio;
    audio.onended = () => setPlayingClientId(null);
    audio.onerror = () => setPlayingClientId(null);
    try {
      await audio.play();
      setPlayingClientId(clientId);
    } catch {
      setPlayingClientId(null);
    }
  }

  // ============================================================================
  // LOGGED-IN PRACTICE DESK (Quiet, focused therapist workspace)
  // ============================================================================
  if (therapist) {
    return (
      <div className="min-h-screen bg-[#FDF8F5] text-[#1C1B19]">
        <header className="border-b border-[#DEC0B8] bg-[#F8F3EF] px-4 sm:px-6">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <span className="h-2 w-2 rounded-full bg-[#B84A27]" aria-hidden="true" />
              <span className="font-serif-editorial text-xl text-[#1C1B19]">In The Room</span>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="hidden text-xs font-bold text-[#57423C] sm:inline">
                {therapist.name}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#8B716A] bg-white px-3.5 py-1.5 text-xs font-bold text-[#1C1B19] transition-colors hover:border-[#973311] hover:text-[#973311]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          {/* Therapist Context Banner */}
          <section className="mb-10 flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#DEC0B8] bg-white p-6">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#FCDCD3] text-[#973311]">
                <UserCheck className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-serif-editorial text-2xl text-[#1C1B19]">
                  Welcome back, {therapist.name}
                </h1>
                <p className="font-mono-editorial mt-0.5 text-[11px] uppercase tracking-wider text-[#57423C]">
                  {therapist.trainingLevel || 'Early-career trainee'} · Focus:{' '}
                  {therapist.focusArea || 'Active listening & continuity'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onResetWorkspace}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DEC0B8] px-3.5 py-1.5 text-xs font-bold text-[#57423C] transition-colors hover:border-[#BA1A1A] hover:text-[#BA1A1A]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset My Sessions
            </button>
          </section>

          {/* Active Caseload */}
          <section aria-labelledby="caseload-heading" className="mb-12">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#973311]">
                  Practice Desk
                </p>
                <h2
                  id="caseload-heading"
                  className="mt-1 font-serif-editorial text-3xl text-[#1C1B19]"
                >
                  Your Practice Clients
                </h2>
              </div>
              <span className="text-xs text-[#57423C]">
                Select a client to review notes or begin your next session
              </span>
            </div>

            {loading ? (
              <div className="grid gap-6 sm:grid-cols-2">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-64 animate-pulse rounded-md border border-[#DEC0B8] bg-white p-6"
                  />
                ))}
              </div>
            ) : (
              <div className="grid gap-6 sm:grid-cols-2">
                {clients.map((client) => (
                  <article
                    key={client.id}
                    className="flex flex-col justify-between overflow-hidden rounded-md border border-[#DEC0B8] bg-white transition-colors hover:border-[#973311]"
                  >
                    <div className="grid sm:grid-cols-12">
                      <div className="aspect-[4/3] overflow-hidden bg-[#F2EDE9] sm:col-span-5 sm:aspect-auto sm:h-full">
                        <img
                          src={client.imageUrl}
                          alt={client.name}
                          className="h-full w-full object-cover object-top"
                        />
                      </div>
                      <div className="flex flex-col justify-between p-5 sm:col-span-7">
                        <div>
                          <div className="flex items-baseline justify-between gap-2">
                            <h3 className="font-serif-editorial text-2xl text-[#1C1B19]">
                              {client.name}
                            </h3>
                            <span className="font-mono-editorial text-[11px] text-[#57423C]">
                              {client.age} · {client.location.toUpperCase()}
                            </span>
                          </div>
                          <p className="mt-1 text-xs font-bold text-[#973311]">
                            {client.occupation}
                          </p>
                          <p className="mt-3 text-sm leading-relaxed text-[#57423C]">
                            {client.presentingConcern}
                          </p>
                        </div>

                        <div className="mt-5 flex items-center justify-between border-t border-[#DEC0B8] pt-3.5">
                          <div className="font-mono-editorial text-[11px] text-[#57423C]">
                            {client.sessionCount === 0
                              ? 'SESSION 01 READY'
                              : `${client.sessionCount} COMPLETED`}
                          </div>
                          <button
                            type="button"
                            onClick={() => onSelectClient(client.id)}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#973311] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#B84A27]"
                          >
                            {client.sessionCount === 0 ? 'Open Client' : 'Continue'}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[#DEC0B8] pt-6 text-xs text-[#57423C]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#973311]" />
              <span>Simulated training environment · Fictional clients only</span>
            </div>
            <button
              type="button"
              onClick={onOpenInspector}
              className="inline-flex items-center gap-1.5 font-bold text-[#57423C] hover:text-[#973311]"
            >
              <BrainCircuit className="h-3.5 w-3.5" />
              Developer Memory Inspector
            </button>
          </footer>
        </main>
      </div>
    );
  }

  // ============================================================================
  // GUEST PRODUCT LANDING PAGE (Shows the product from the therapist's journey)
  // ============================================================================
  return (
    <div className="min-h-screen bg-[#FDF8F5] text-[#1C1B19]">
      <OnboardingModal
        open={modalOpen}
        initialTab={modalTab}
        onClose={() => setModalOpen(false)}
        onAuthenticated={onAuthenticated}
      />

      {/* Minimal Product Header */}
      <header className="sticky top-0 z-40 border-b border-[#57423C]/30 bg-[#141311]/95 text-[#E6E2DE] backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:h-16 sm:px-6">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#B84A27]" aria-hidden="true" />
            <span className="font-serif-editorial text-lg tracking-tight text-[#E6E2DE] sm:text-xl">
              In The Room
            </span>
          </div>

          <nav className="hidden items-center gap-7 text-xs text-[#DEC0B8] md:flex">
            <a href="#clients" className="transition-colors hover:text-[#E6E2DE]">
              Meet the Clients
            </a>
            <a href="#how-it-works" className="transition-colors hover:text-[#E6E2DE]">
              Therapist Journey
            </a>
            <a href="#use-cases" className="transition-colors hover:text-[#E6E2DE]">
              Use Cases
            </a>
          </nav>

          <div className="flex items-center gap-2">
            {config?.googleClientId && <div ref={googleBtnRef} className="hidden sm:block" />}
            <button
              type="button"
              onClick={() => {
                setModalTab('login');
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#57423C] px-3.5 py-1.5 text-xs font-bold text-[#E6E2DE] transition-colors hover:border-[#FFB59F]"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setModalTab('register');
                setModalOpen(true);
              }}
              className="rounded-full bg-[#B84A27] px-4 py-1.5 text-xs font-bold text-[#FFECE7] transition-colors hover:bg-[#973311]"
            >
              Start Practising
            </button>
          </div>
        </div>
      </header>

      {/* Product Hero: Shows the value AND a live glimpse inside the room */}
      <section className="relative overflow-hidden border-b border-[#57423C]/40 bg-[#0F0E0C] px-4 py-14 text-[#E6E2DE] sm:px-6 sm:py-20">
        <div className="absolute inset-0">
          <img
            src="/images/hero-room.jpg"
            alt="Quiet therapy room with two leather armchairs in late afternoon window light"
            className="h-full w-full object-cover object-center opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0F0E0C] via-[#141311]/90 to-[#141311]/75" />
        </div>

        <div className="relative z-10 mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <p className="font-mono-editorial mb-3 text-xs uppercase tracking-widest text-[#FFB59F]">
              Voice AI Practice for Therapists
            </p>
            <h1 className="font-serif-editorial text-4xl leading-tight tracking-tight text-[#E6E2DE] sm:text-5xl">
              Practise real therapy conversations across sessions.
            </h1>
            <p className="mt-4 text-base leading-relaxed text-[#DEC0B8]">
              Have live voice conversations with distinct fictional AI clients, practise navigating
              different conversational situations, and return across multiple sessions with a client
              who remembers what you discussed—then review your transcripts afterwards.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setModalTab('register');
                  setModalOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-full bg-[#B84A27] px-6 py-3 text-sm font-bold text-[#FFECE7] transition-colors hover:bg-[#973311]"
              >
                Create Therapist Account
                <ArrowRight className="h-4 w-4" />
              </button>
              <a
                href="#clients"
                className="inline-flex items-center gap-2 rounded-full border border-[#57423C] bg-[#1C1B19]/80 px-5 py-3 text-sm font-bold text-[#E6E2DE] transition-colors hover:border-[#FFB59F]"
              >
                <Volume2 className="h-4 w-4 text-[#FFB59F]" />
                Hear Client Intros
              </a>
            </div>
            {authError && <p className="mt-3 text-xs text-[#FFB4AB]">{authError}</p>}
          </div>

          {/* Live Product Preview Window */}
          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-lg border border-[#57423C] bg-[#141311]/95 shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#57423C] bg-[#0F0E0C] px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#B84A27]" />
                  <span className="font-serif-editorial text-sm text-[#E6E2DE]">
                    Maya · Session 02
                  </span>
                </div>
                <span className="font-mono-editorial text-[11px] text-[#7DD1FA]">
                  3 MEMORIES LINKED
                </span>
              </div>

              <div className="space-y-4 p-5">
                <div className="flex items-center gap-3.5">
                  <img
                    src="/images/maya.jpg"
                    alt="Maya"
                    className="h-12 w-12 rounded-full border border-[#57423C] object-cover object-top"
                  />
                  <div>
                    <p className="font-mono-editorial text-[11px] text-[#FFB59F]">
                      LIVE VOICE · SESSION 02 · MAYA
                    </p>
                    <p className="text-xs text-[#DEC0B8]">
                      Continuing from your previous conversation
                    </p>
                  </div>
                </div>

                <div className="space-y-3 border-t border-[#57423C]/60 pt-4 text-sm">
                  <div>
                    <span className="font-mono-editorial text-[10px] text-[#FFB59F]">
                      YOU (THERAPIST)
                    </span>
                    <p className="mt-0.5 text-[#DEC0B8]">
                      &ldquo;Last week you mentioned feeling guilty whenever you say no to your
                      parents. Did anything come up this week?&rdquo;
                    </p>
                  </div>
                  <div className="rounded-r border-l-2 border-[#B84A27] bg-[#1C1B19] p-3">
                    <span className="font-mono-editorial text-[10px] text-[#A68B83]">
                      MAYA · RECALLING SESSION 01
                    </span>
                    <p className="font-serif-editorial mt-0.5 text-base text-[#E6E2DE]">
                      &ldquo;Actually yes... I cancelled one evening class on Wednesday, and then
                      spent the whole night wondering if I was being selfish.&rdquo;
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[#57423C]/60 pt-3 text-[11px] text-[#A68B83]">
                  <span className="inline-flex items-center gap-1.5">
                    <Mic className="h-3.5 w-3.5 text-[#FFB59F]" />
                    Live voice conversation · Multi-session memory
                  </span>
                  <span className="font-mono-editorial text-[#7DD1FA]">TRANSCRIPT & REVIEW</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        {/* Meet the Clients (Play Intro directly on card!) */}
        <section id="clients" aria-labelledby="clients-heading" className="mb-16">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#973311]">
                01 · Meet the Clients
              </p>
              <h2 id="clients-heading" className="mt-1 font-serif-editorial text-3xl text-[#1C1B19]">
                Listen before you step into the room
              </h2>
            </div>
            <span className="text-xs text-[#57423C]">
              Preview any client&apos;s voice introduction now — sign in when ready to talk
            </span>
          </div>

          {loading ? (
            <div className="grid gap-6 sm:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-64 animate-pulse rounded-md border border-[#DEC0B8] bg-white p-6"
                />
              ))}
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2">
              {clients.map((client) => {
                const isPlaying = playingClientId === client.id;
                return (
                  <article
                    key={client.id}
                    className="flex flex-col justify-between overflow-hidden rounded-md border border-[#DEC0B8] bg-white transition-colors hover:border-[#973311]"
                  >
                    <div className="grid sm:grid-cols-12">
                      <div className="aspect-[4/3] overflow-hidden bg-[#F2EDE9] sm:col-span-5 sm:aspect-auto sm:h-full">
                        <img
                          src={client.imageUrl}
                          alt={client.name}
                          className="h-full w-full object-cover object-top"
                        />
                      </div>
                      <div className="flex flex-col justify-between p-5 sm:col-span-7">
                        <div>
                          <div className="flex items-baseline justify-between gap-2">
                            <h3 className="font-serif-editorial text-2xl text-[#1C1B19]">
                              {client.name}
                            </h3>
                            <span className="font-mono-editorial text-[11px] text-[#57423C]">
                              {client.age} · {client.location.toUpperCase()}
                            </span>
                          </div>
                          <p className="mt-1 text-xs font-bold text-[#973311]">
                            {client.occupation}
                          </p>
                          <p className="mt-3 text-sm leading-relaxed text-[#57423C]">
                            {client.presentingConcern}
                          </p>
                        </div>

                        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#DEC0B8] pt-3.5">
                          <button
                            type="button"
                            onClick={() => void toggleCardIntro(client.id)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#DEC0B8] bg-[#FDF8F5] px-3 py-1.5 text-xs font-bold text-[#1C1B19] transition-colors hover:border-[#973311] hover:text-[#973311]"
                          >
                            {isPlaying ? (
                              <Square className="h-3 w-3 text-[#B84A27]" />
                            ) : (
                              <Volume2 className="h-3 w-3 text-[#973311]" />
                            )}
                            {isPlaying ? 'Stop Intro' : 'Play Intro'}
                          </button>

                          <button
                            type="button"
                            onClick={() => onSelectClient(client.id)}
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#973311] hover:underline"
                          >
                            View Profile
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. Complete Therapist Journey (6 Stages + 3-Session Continuity) */}
        <section
          id="how-it-works"
          className="mb-16 rounded-md border border-[#DEC0B8] bg-[#F8F3EF] p-6 sm:p-10"
        >
          <div className="mb-8 max-w-2xl">
            <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#973311]">
              02 · Therapist Journey
            </p>
            <h2 className="mt-1 font-serif-editorial text-3xl text-[#1C1B19]">
              How the experience works, from first meeting to next week&apos;s return
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#57423C]">
              In The Room is not a reset-per-turn chatbot. Each stage is built around how a
              therapist prepares, listens, reflects, and continues a conversation across sessions.
            </p>
          </div>

          <div className="divide-y divide-[#DEC0B8] border-b border-t border-[#DEC0B8]">
            {THERAPIST_JOURNEY_STAGES.map((stage) => (
              <div
                key={stage.num}
                className="grid gap-4 py-6 sm:grid-cols-12 sm:items-start sm:gap-6"
              >
                <div className="font-mono-editorial text-sm font-medium text-[#973311] sm:col-span-1">
                  {stage.num}
                </div>
                <div className="sm:col-span-4">
                  <h3 className="font-serif-editorial text-xl text-[#1C1B19]">{stage.title}</h3>
                </div>
                <div className="space-y-3 sm:col-span-7">
                  <p className="text-sm leading-relaxed text-[#57423C]">{stage.description}</p>
                  {stage.highlights && (
                    <div className="flex flex-wrap gap-2">
                      {stage.highlights.map((item) => (
                        <span
                          key={item}
                          className="rounded-sm border border-[#DEC0B8] bg-white px-2.5 py-1 text-xs font-bold text-[#57423C]"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Visually Prominent 3-Session Continuity Sequence */}
          <div className="mt-8 rounded-md border border-[#57423C] bg-[#141311] p-6 text-[#E6E2DE] sm:p-8">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-[#57423C] pb-4">
              <div>
                <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#FFB59F]">
                  Multi-Session Continuity
                </p>
                <h3 className="mt-1 font-serif-editorial text-2xl text-[#E6E2DE]">
                  One client, across three sessions
                </h3>
              </div>
              <span className="font-mono-editorial text-[11px] text-[#7DD1FA]">
                NOT A FIXED SCRIPT
              </span>
            </div>

            <div className="grid gap-5 md:grid-cols-3">
              {THREE_SESSION_CONTINUITY.map((item) => (
                <div
                  key={item.session}
                  className="rounded border border-[#57423C] bg-[#1C1B19] p-5"
                >
                  <span className="font-mono-editorial text-xs text-[#FFB59F]">
                    {item.session.toUpperCase()}
                  </span>
                  <h4 className="mt-1.5 font-serif-editorial text-lg text-[#E6E2DE]">
                    {item.title}
                  </h4>
                  <p className="mt-2 text-xs leading-relaxed text-[#DEC0B8]">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>

            <p className="mt-5 text-xs leading-relaxed text-[#A68B83]">
              Conversations do not follow a guaranteed progression. What a client remembers or
              revisits in Session 2 and Session 3 depends on what you actually explored together.
            </p>
          </div>
        </section>

        {/* 3. Possible Use Cases (5 Categories · 26 Discoverable Scenarios) */}
        <section id="use-cases" className="mb-16">
          <div className="mb-8 max-w-2xl">
            <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#973311]">
              03 · Use Cases
            </p>
            <h2 className="mt-1 font-serif-editorial text-3xl text-[#1C1B19]">
              26 conversational situations therapists can practise
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#57423C]">
              Rather than 26 separate scripted bots, these are the real clinical situations and
              conversational challenges you can explore across Maya, Kabir, Liam, and Anonymous.
            </p>
          </div>

          <div className="space-y-6">
            {USE_CASE_CATEGORIES.map((category) => (
              <section
                key={category.num}
                aria-labelledby={`cat-${category.num}`}
                className={`rounded-md border p-6 sm:p-8 ${
                  category.featured
                    ? 'border-[#57423C] bg-[#141311] text-[#E6E2DE]'
                    : 'border-[#DEC0B8] bg-white text-[#1C1B19]'
                }`}
              >
                <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
                  <div className="lg:col-span-4">
                    <span
                      className={`font-mono-editorial text-xs uppercase tracking-widest ${
                        category.featured ? 'text-[#FFB59F]' : 'text-[#973311]'
                      }`}
                    >
                      Category {category.num}
                    </span>
                    <h3
                      id={`cat-${category.num}`}
                      className={`mt-1.5 font-serif-editorial text-2xl ${
                        category.featured ? 'text-[#E6E2DE]' : 'text-[#1C1B19]'
                      }`}
                    >
                      {category.title}
                    </h3>
                    <p
                      className={`mt-2 text-xs leading-relaxed ${
                        category.featured ? 'text-[#DEC0B8]' : 'text-[#57423C]'
                      }`}
                    >
                      {category.intro}
                    </p>
                  </div>

                  <ol className="grid gap-4 sm:grid-cols-2 lg:col-span-8">
                    {category.scenarios.map((scenario) => (
                      <li
                        key={scenario.num}
                        className={`rounded border p-4 ${
                          category.featured
                            ? 'border-[#57423C] bg-[#1C1B19]'
                            : 'border-[#DEC0B8] bg-[#FDF8F5]'
                        }`}
                      >
                        <div className="flex items-baseline gap-2">
                          <span
                            className={`font-mono-editorial text-xs ${
                              category.featured ? 'text-[#FFB59F]' : 'text-[#973311]'
                            }`}
                          >
                            {String(scenario.num).padStart(2, '0')}
                          </span>
                          <h4
                            className={`text-sm font-bold ${
                              category.featured ? 'text-[#E6E2DE]' : 'text-[#1C1B19]'
                            }`}
                          >
                            {scenario.title}
                          </h4>
                        </div>
                        <p
                          className={`mt-1.5 text-xs leading-relaxed ${
                            category.featured ? 'text-[#DEC0B8]' : 'text-[#57423C]'
                          }`}
                        >
                          {scenario.description}
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
              </section>
            ))}
          </div>
        </section>

        {/* Honest Product Scope & Boundaries */}
        <section className="mb-12 rounded-md border border-[#DEC0B8] bg-[#F8F3EF] p-6 text-xs leading-relaxed text-[#57423C]">
          <p className="font-mono-editorial text-[11px] uppercase tracking-widest text-[#973311]">
            What Is Implemented Today vs. Future Scope
          </p>
          <p className="mt-2">
            <strong className="text-[#1C1B19]">Available now:</strong> Therapist account sign-up
            and login, training-stage &amp; focus notes, pre-recorded client voice intros, live
            voice conversations with Maya, Kabir, Liam, and Anonymous, persistent multi-session
            memory, full transcripts, session summaries, formative reflection scorecards (not a
            validated measure of clinical competence), and PDF export.
          </p>
          <p className="mt-1.5">
            <strong className="text-[#1C1B19]">Planned beyond this MVP:</strong> Dedicated
            supervisor accounts, shared cohort review dashboards, and institutional administration.
          </p>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[#DEC0B8] pt-6 text-xs text-[#57423C]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#973311]" />
            <span>
              Simulated training environment · Fictional clients only · Do not enter real patient
              data
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenInspector}
            className="inline-flex items-center gap-1.5 font-bold text-[#57423C] hover:text-[#973311]"
          >
            <BrainCircuit className="h-3.5 w-3.5" />
            Developer Memory Inspector
          </button>
        </footer>
      </main>
    </div>
  );
}
