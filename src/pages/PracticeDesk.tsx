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
              Speak live with AI clients who hesitate, deflect, and remember what you actually
              discussed last week—then review your transcript and tailored reflection scorecard.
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
                      LIVE VOICE · DEEPGRAM FLUX PRIYA
                    </p>
                    <p className="text-xs text-[#DEC0B8]">
                      Listening & responding in real time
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
                    Full-duplex voice · Instant barge-in
                  </span>
                  <span className="font-mono-editorial text-[#7DD1FA]">SCORECARD & PDF</span>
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

        {/* 1. Complete Therapist Journey (How the Product Works) */}
        <section
          id="how-it-works"
          className="mb-16 rounded-md border border-[#DEC0B8] bg-[#F8F3EF] p-6 sm:p-10"
        >
          <div className="mb-8 max-w-2xl">
            <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#973311]">
              02 · How It Works (Therapist&apos;s Point of View)
            </p>
            <h2 className="mt-1 font-serif-editorial text-3xl text-[#1C1B19]">
              Your complete journey, from sign-up to next week&apos;s session
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#57423C]">
              In The Room is designed around the rhythm of real clinical work—not single-turn
              prompts. Every step mirrors how a therapist prepares, listens, reflects, and builds
              continuity over time.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            <div className="rounded border border-[#DEC0B8] bg-white p-5">
              <span className="font-mono-editorial text-xs text-[#973311]">01 · SIGN UP & CONTEXT</span>
              <h3 className="mt-1.5 font-serif-editorial text-lg text-[#1C1B19]">
                Set your practice profile
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57423C]">
                Create an account with your training stage and primary focus (such as active
                listening or working with silence). Your sessions remain private to your workspace,
                and your profile tailors post-session feedback without altering client behaviour.
              </p>
            </div>

            <div className="rounded border border-[#DEC0B8] bg-white p-5">
              <span className="font-mono-editorial text-xs text-[#973311]">02 · CHOOSE A CLIENT</span>
              <h3 className="mt-1.5 font-serif-editorial text-lg text-[#1C1B19]">
                Review intake & hear their voice
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57423C]">
                Browse your caseload and read only what a real therapist would know beforehand—or
                pick <strong className="text-[#1C1B19]">Anonymous</strong> for a blank intake. Play
                each client&apos;s pre-recorded voice intro before opening the room.
              </p>
            </div>

            <div className="rounded border border-[#DEC0B8] bg-white p-5">
              <span className="font-mono-editorial text-xs text-[#973311]">03 · LIVE VOICE SESSION</span>
              <h3 className="mt-1.5 font-serif-editorial text-lg text-[#1C1B19]">
                Speak naturally in the room
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57423C]">
                Have an unscripted, hands-free voice conversation. Clients pause, hesitate, deflect
                abrupt questions, or open up gradually depending on how you listen and respond.
              </p>
            </div>

            <div className="rounded border border-[#DEC0B8] bg-white p-5">
              <span className="font-mono-editorial text-xs text-[#973311]">04 · TRANSCRIPT & SUMMARY</span>
              <h3 className="mt-1.5 font-serif-editorial text-lg text-[#1C1B19]">
                Review what actually happened
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57423C]">
                When the session ends, your exact turn-by-turn transcript is saved alongside a
                structured summary of topics discussed, client intentions, and unresolved threads.
              </p>
            </div>

            <div className="rounded border border-[#DEC0B8] bg-white p-5">
              <span className="font-mono-editorial text-xs text-[#973311]">05 · SCORECARD & PDF</span>
              <h3 className="mt-1.5 font-serif-editorial text-lg text-[#1C1B19]">
                Reflect & export for supervision
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57423C]">
                Inspect a formative Gemini reflection scorecard grounded in your transcript and
                training stage, then export a formatted PDF report to bring into supervision.
              </p>
            </div>

            <div className="rounded border border-[#DEC0B8] bg-white p-5">
              <span className="font-mono-editorial text-xs text-[#973311]">06 · RETURN NEXT WEEK</span>
              <h3 className="mt-1.5 font-serif-editorial text-lg text-[#1C1B19]">
                Continue the relationship
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57423C]">
                Come back for Session 2 or 3. The client remembers what you actually explored—without
                inventing advice you never gave—and brings new developments into the room.
              </p>
            </div>
          </div>
        </section>

        {/* 2. Possible Use Cases */}
        <section id="use-cases" className="mb-16">
          <div className="mb-8 max-w-2xl">
            <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#973311]">
              03 · Possible Use Cases
            </p>
            <h2 className="mt-1 font-serif-editorial text-3xl text-[#1C1B19]">
              Situations, client scenarios & skills you can practise
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#57423C]">
              Every client and session arc is built to help early-career therapists rehearse real
              interpersonal challenges in a safe, repeatable environment.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <article className="rounded-md border border-[#DEC0B8] bg-white p-5">
              <h3 className="font-serif-editorial text-lg text-[#1C1B19]">
                Blank-Slate Intake & Discovery
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57423C]">
                Practise with <strong className="text-[#1C1B19]">Anonymous</strong> when almost no
                background is given—learning to ask open questions, notice what isn&apos;t said,
                and uncover hidden grief or caregiving exhaustion without jumping to conclusions.
              </p>
            </article>

            <article className="rounded-md border border-[#DEC0B8] bg-white p-5">
              <h3 className="font-serif-editorial text-lg text-[#1C1B19]">
                Multi-Session Continuity & Follow-Up
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57423C]">
                Reopen unresolved threads from Session 1 in Session 2 and 3 naturally—practising how
                to check in on agreed reflections without sounding mechanical.
              </p>
            </article>

            <article className="rounded-md border border-[#DEC0B8] bg-white p-5">
              <h3 className="font-serif-editorial text-lg text-[#1C1B19]">
                Caregiver Guilt & Boundary Work
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57423C]">
                Work with <strong className="text-[#1C1B19]">Maya</strong>, who minimises her own
                exhaustion and pivots to others&apos; needs—practising gentle reflection around
                unspoken resentment and personal boundaries.
              </p>
            </article>

            <article className="rounded-md border border-[#DEC0B8] bg-white p-5">
              <h3 className="font-serif-editorial text-lg text-[#1C1B19]">
                Identity, Coming Out & Family Pressure
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57423C]">
                Support <strong className="text-[#1C1B19]">Kabir</strong> as he navigates living
                openly as a gay man while staying deeply loyal to a traditional family—practising
                cultural sensitivity without forcing a resolution.
              </p>
            </article>

            <article className="rounded-md border border-[#DEC0B8] bg-white p-5">
              <h3 className="font-serif-editorial text-lg text-[#1C1B19]">
                Burnout, Transition & Restlessness
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57423C]">
                Sit with <strong className="text-[#1C1B19]">Liam</strong>, a burnt-out traveller
                searching for peace in India—practising how to stay with existential emptiness
                rather than offering quick travel or meditation fixes.
              </p>
            </article>

            <article className="rounded-md border border-[#DEC0B8] bg-white p-5">
              <h3 className="font-serif-editorial text-lg text-[#1C1B19]">
                Resisting the &ldquo;Fix-It&rdquo; Reflex
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57423C]">
                Notice when you rush to give advice or reassurance. Use transcripts and scorecards
                to practise tolerating silence, reflecting emotion, and handling client pushback.
              </p>
            </article>

            <article className="rounded-md border border-[#DEC0B8] bg-white p-5">
              <h3 className="font-serif-editorial text-lg text-[#1C1B19]">
                Supervision & Pre-Practicum Prep
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57423C]">
                Build spoken confidence before seeing real-world clients, and export clean PDF
                session records to review pacing, attunement, and missed cues with a supervisor.
              </p>
            </article>
          </div>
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
