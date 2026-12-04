import {
  ArrowRight,
  BrainCircuit,
  LogIn,
  LogOut,
  RotateCcw,
  ShieldCheck,
  Square,
  UserCheck,
  Volume2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ClientSummaryCard, PublicAppConfig, TherapistProfile } from '../../shared/types';
import { OnboardingModal } from '../components/OnboardingModal';
import { ParallaxFrame, RevealBlock } from '../components/ParallaxFrame';
import {
  THERAPIST_JOURNEY_STAGES,
  THREE_SESSION_CONTINUITY,
  USE_CASE_CATEGORIES,
} from '../data/landingContent';
import { signInWithGoogle } from '../lib/api';

const CLIENT_PORTRAIT_POSITION: Record<string, string> = {
  anonymous: 'object-[50%_22%] sm:object-top',
  maya: 'object-[50%_20%] sm:object-top',
  kabir: 'object-[50%_38%] sm:object-top',
  liam: 'object-[50%_18%] sm:object-top',
};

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
  const [scrollProgress, setScrollProgress] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    let rafId: number | null = null;
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        const y = Math.min(1, Math.max(0, window.scrollY / 520));
        setScrollProgress(y);
        rafId = null;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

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
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 sm:h-16">
            <div className="flex items-center gap-2.5">
              <span className="h-2 w-2 rounded-full bg-[#B84A27]" aria-hidden="true" />
              <span className="font-serif-editorial text-lg text-[#1C1B19] sm:text-xl">
                In The Room
              </span>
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

        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
          {/* Therapist Context Banner */}
          <section className="mb-8 flex flex-col items-start justify-between gap-4 rounded-md border border-[#DEC0B8] bg-white p-4 sm:mb-10 sm:flex-row sm:items-center sm:p-6">
            <div className="flex items-start gap-3 sm:items-center sm:gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FCDCD3] text-[#973311] sm:h-11 sm:w-11">
                <UserCheck className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-serif-editorial text-xl text-[#1C1B19] sm:text-2xl">
                  Welcome back, {therapist.name}
                </h1>
                <p className="font-mono-editorial mt-1 text-[11px] uppercase tracking-wider text-[#57423C]">
                  {therapist.trainingLevel || 'Early-career trainee'} · Focus:{' '}
                  {therapist.focusArea || 'Active listening & continuity'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onResetWorkspace}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-[#DEC0B8] px-3.5 py-2 text-xs font-bold text-[#57423C] transition-colors hover:border-[#BA1A1A] hover:text-[#BA1A1A] sm:w-auto sm:py-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset My Sessions
            </button>
          </section>

          {/* Active Caseload */}
          <section aria-labelledby="caseload-heading" className="mb-10 sm:mb-12">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-2 sm:mb-6">
              <div>
                <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#973311]">
                  Practice Desk
                </p>
                <h2
                  id="caseload-heading"
                  className="mt-1 font-serif-editorial text-2xl text-[#1C1B19] sm:text-3xl"
                >
                  Your Practice Clients
                </h2>
              </div>
              <span className="text-xs text-[#57423C]">
                Select a client to review notes or begin your next session
              </span>
            </div>

            {loading ? (
              <div className="grid gap-5 sm:grid-cols-2 sm:gap-6">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-64 animate-pulse rounded-md border border-[#DEC0B8] bg-white p-6"
                  />
                ))}
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 sm:gap-6">
                {clients.map((client) => (
                  <article
                    key={client.id}
                    className="flex flex-col justify-between overflow-hidden rounded-md border border-[#DEC0B8] bg-white transition-colors hover:border-[#973311]"
                  >
                    <div className="grid sm:grid-cols-12">
                      <div className="aspect-square overflow-hidden bg-[#F2EDE9] sm:col-span-5 sm:aspect-auto sm:h-full">
                        <img
                          src={client.imageUrl}
                          alt={client.name}
                          className={`h-full w-full object-cover ${
                            CLIENT_PORTRAIT_POSITION[client.id] || 'object-[50%_22%] sm:object-top'
                          }`}
                        />
                      </div>
                      <div className="flex flex-col justify-between p-4 sm:col-span-7 sm:p-5">
                        <div>
                          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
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
                          <p className="mt-2.5 text-sm leading-relaxed text-[#57423C] sm:mt-3">
                            {client.presentingConcern}
                          </p>
                        </div>

                        <div className="mt-4 flex items-center justify-between border-t border-[#DEC0B8] pt-3.5 sm:mt-5">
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
              Supervised Practice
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

      {/* Immersive Room Hero — Two people in conversation, editorial composition */}
      <section className="relative overflow-hidden bg-[#141311] text-[#E6E2DE]">
        {/* Mobile: Deliberate crop framing both people in conversation, followed by readable copy */}
        <div className="relative aspect-[4/3] w-full overflow-hidden sm:aspect-[16/10] lg:hidden">
          <img
            src="/images/hero-room.jpg"
            alt="Two people sitting opposite each other in armchairs having a quiet therapy conversation"
            className="h-full w-full object-cover object-[50%_22%]"
          />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#141311] via-[#141311]/55 to-transparent" />
        </div>

        {/* Desktop: Full-viewport cinematic side-angle conversation (fits above fold across laptop & 1080p screens) */}
        <div className="relative hidden lg:flex lg:min-h-[calc(100svh-4rem)] lg:flex-col lg:justify-end">
          <img
            src="/images/hero-room.jpg"
            alt="Two people sitting opposite each other in armchairs having a quiet therapy conversation"
            style={{
              transform: `translate3d(0, ${(scrollProgress * 28).toFixed(1)}px, 0) scale(${(1.03 + scrollProgress * 0.05).toFixed(4)})`,
            }}
            className="absolute inset-0 h-full w-full object-cover object-[50%_25%] transition-transform duration-150 ease-out will-change-transform"
          />
          {/* Natural lower-edge & lower-left gradient scrim so text stays directly over the darker area without a box */}
          <div className="absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-[#141311]/95 via-[#141311]/55 to-transparent" />
          <div className="pointer-events-none absolute inset-y-0 left-0 w-[60%] bg-gradient-to-r from-[#141311]/65 via-[#141311]/25 to-transparent" />

          <div
            style={{ opacity: Math.max(0.25, 1 - scrollProgress * 0.85) }}
            className="relative z-10 mx-auto grid w-full max-w-6xl items-end gap-8 px-6 pb-14 pt-20 lg:grid-cols-12 xl:pb-20"
          >
            {/* Left: Expressive Headline & Restrained CTA */}
            <div className="lg:col-span-7">
              <p className="font-mono-editorial mb-2.5 text-xs uppercase tracking-widest text-[#FFB59F] drop-shadow-[0_1px_6px_rgba(20,19,17,0.85)]">
                Voice &amp; Text Practice · Clinical Supervision
              </p>
              <h1 className="font-serif-editorial text-4xl leading-[1.08] tracking-tight text-[#FDF8F5] drop-shadow-[0_2px_12px_rgba(20,19,17,0.85)] xl:text-5xl">
                Every conversation begins in the room.
              </h1>
              <p className="mt-3.5 max-w-xl text-base leading-relaxed text-[#F5F0EC]/95 drop-shadow-[0_1px_8px_rgba(20,19,17,0.85)]">
                Practise real conversations with fictional AI clients. Listen, respond, explore
                difficult moments and return to the same client across multiple sessions.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-5">
                <button
                  type="button"
                  onClick={() => {
                    setModalTab('register');
                    setModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-full bg-[#B84A27] px-5 py-2.5 text-sm font-bold text-[#FFECE7] shadow-sm transition-colors hover:bg-[#973311]"
                >
                  Start Practising
                  <ArrowRight className="h-4 w-4" />
                </button>
                <a
                  href="#clients"
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-[#F5F0EC] underline-offset-4 drop-shadow-[0_1px_6px_rgba(20,19,17,0.85)] transition-colors hover:text-[#FFB59F] hover:underline"
                >
                  <Volume2 className="h-4 w-4 text-[#FFB59F]" />
                  Hear client intros
                </a>
              </div>
              {authError && <p className="mt-3 text-xs text-[#FFB4AB]">{authError}</p>}
            </div>

            {/* Right: Restrained Editorial Excerpt positioned cleanly within the hero */}
            <div className="border-l-2 border-[#B84A27] pl-4 lg:col-span-4 lg:col-start-9 lg:pb-1">
              <div className="flex items-center gap-2.5">
                <img
                  src="/images/maya.jpg"
                  alt="Maya"
                  className="h-7 w-7 rounded-full border border-[#E6E2DE]/30 object-cover object-top"
                />
                <span className="font-mono-editorial text-[11px] uppercase tracking-wider text-[#FFB59F]">
                  Illustrative · Session 02 · Maya
                </span>
              </div>
              <p className="font-serif-editorial mt-2 text-sm italic leading-relaxed text-[#F5F0EC]/95 xl:text-base">
                &ldquo;I cancelled one evening class on Wednesday, and then spent the night
                wondering if I was being selfish.&rdquo;
              </p>
            </div>
          </div>
        </div>

        {/* Mobile Copy & Grounded Caption below the unobstructed 16:9 photo */}
        <div className="px-4 pb-10 pt-2 sm:px-6 lg:hidden">
          <p className="font-mono-editorial mb-2 text-[11px] uppercase tracking-widest text-[#FFB59F]">
            In The Room
          </p>
          <h1 className="font-serif-editorial text-3xl leading-tight tracking-tight text-[#FDF8F5] sm:text-4xl">
            Every conversation begins in the room.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#DEC0B8]">
            Practise real conversations with fictional AI clients. Listen, respond, explore
            difficult moments and return to the same client across multiple sessions.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => {
                setModalTab('register');
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-full bg-[#B84A27] px-5 py-2.5 text-xs font-bold text-[#FFECE7] transition-colors hover:bg-[#973311]"
            >
              Start Practising
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <a
              href="#clients"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F5F0EC] hover:text-[#FFB59F]"
            >
              <Volume2 className="h-4 w-4 text-[#FFB59F]" />
              Hear client intros
            </a>
          </div>
          {authError && <p className="mt-3 text-xs text-[#FFB4AB]">{authError}</p>}

          <div className="mt-6 border-l-2 border-[#B84A27] pl-4">
            <span className="font-mono-editorial text-[10px] uppercase tracking-wider text-[#FFB59F]">
              Illustrative · Session 02 · Maya
            </span>
            <p className="font-serif-editorial mt-1.5 text-sm italic leading-snug text-[#E6E2DE]">
              &ldquo;I cancelled one evening class on Wednesday, and then spent the night wondering
              if I was being selfish.&rdquo;
            </p>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        {/* The Problem We Solve: Breaking the Early-Career Chicken-and-Egg Cycle */}
        <section
          aria-labelledby="problem-heading"
          className="mb-16 rounded-md border border-[#DEC0B8] bg-white p-6 sm:p-10"
        >
          <div className="max-w-3xl">
            <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#973311]">
              Why This Exists · Solving the Chicken-and-Egg Problem
            </p>
            <h2
              id="problem-heading"
              className="mt-1.5 font-serif-editorial text-2xl text-[#1C1B19] sm:text-3xl"
            >
              Early-career therapists cannot get clients without experience—and cannot build
              experience without clients.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#57423C]">
              New therapists face an unfair catch-22: clients and clinics look for seasoned
              practitioners, leaving newly trained therapists with nowhere safe to build fluency.
              This platform bridges that gap in three stages—from simulated practice to real
              clients under active supervision.
            </p>
          </div>

          <div className="mt-7 grid gap-5 md:grid-cols-3">
            <div className="rounded border border-[#DEC0B8] bg-[#FDF8F5] p-5">
              <span className="font-mono-editorial text-xs font-bold text-[#973311]">
                01 · PRACTISE WITH AI CLIENTS
              </span>
              <h3 className="mt-1.5 font-serif-editorial text-lg text-[#1C1B19]">
                Voice &amp; text sessions with memory
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57423C]">
                Work with 4 voice-only clients and 2 text-only clients who remember your prior
                conversations, test your pacing, and reflect realistic hesitation or resistance.
              </p>
            </div>

            <div className="rounded border border-[#DEC0B8] bg-[#FDF8F5] p-5">
              <span className="font-mono-editorial text-xs font-bold text-[#973311]">
                02 · SUPERVISED FEEDBACK
              </span>
              <h3 className="mt-1.5 font-serif-editorial text-lg text-[#1C1B19]">
                Senior supervisors review your work
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57423C]">
                Every session builds your 12-competency performance profile. Senior clinical
                supervisors review your transcripts, highlight missed moments, and guide your
                growth.
              </p>
            </div>

            <div className="rounded border border-[#973311]/40 bg-[#141311] p-5 text-[#E6E2DE]">
              <span className="font-mono-editorial text-xs font-bold text-[#FFB59F]">
                03 · REAL CLIENTS UNDER SUPERVISION
              </span>
              <h3 className="mt-1.5 font-serif-editorial text-lg text-[#FDF8F5]">
                Transition to supervised real care
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#DEC0B8]">
                Once you demonstrate readiness through supervised AI client practice, you are
                matched with real clients under ongoing clinical supervision—breaking the
                chicken-and-egg barrier safely.
              </p>
            </div>
          </div>
        </section>

        {/* Meet the Clients (4 Voice-Only + 2 Text-Only) */}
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
                      <div className="aspect-square overflow-hidden bg-[#F2EDE9] sm:col-span-5 sm:aspect-auto sm:h-full">
                        <img
                          src={client.imageUrl}
                          alt={client.name}
                          className={`h-full w-full object-cover ${
                            CLIENT_PORTRAIT_POSITION[client.id] || 'object-[50%_22%] sm:object-top'
                          }`}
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
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="mt-1 text-xs font-bold text-[#973311]">
                              {client.occupation}
                            </p>
                            <span
                              className={`rounded-full px-2 py-0.5 font-mono-editorial text-[10px] font-bold uppercase ${
                                client.preferredModality === 'text'
                                  ? 'bg-[#E2F0F1] text-[#1D5C63]'
                                  : 'bg-[#F9E5DD] text-[#9A3B1B]'
                              }`}
                            >
                              {client.preferredModality === 'text' ? 'TEXT ONLY' : 'VOICE ONLY'}
                            </span>
                          </div>
                          <p className="mt-3 text-sm leading-relaxed text-[#57423C]">
                            {client.presentingConcern}
                          </p>
                        </div>

                        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#DEC0B8] pt-3.5">
                          {client.preferredModality === 'text' ? (
                            <span className="font-mono-editorial text-[11px] text-[#1D5C63]">
                              TEXT-BASED CLIENT
                            </span>
                          ) : (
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
                          )}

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
        <RevealBlock className="mb-16">
          <section
            id="how-it-works"
            className="rounded-md border border-[#DEC0B8] bg-[#F8F3EF] p-6 sm:p-10"
          >
            <div className="mb-8 grid items-center gap-6 lg:grid-cols-12 lg:gap-10">
              <div className="lg:col-span-6">
                <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#973311]">
                  02 · Therapist Journey
                </p>
                <h2 className="mt-1 font-serif-editorial text-3xl text-[#1C1B19]">
                  How the experience works, from first meeting to next week&apos;s return
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-[#57423C]">
                  In The Room is not a reset-per-turn chatbot. Each stage is built around how a
                  therapist prepares, listens, reflects, and continues a conversation across
                  sessions.
                </p>
              </div>
              <div className="lg:col-span-6">
                <ParallaxFrame
                  src="/images/reflection-desk.jpg"
                  alt="Open linen-bound session notebook, pen, and ceramic mug of tea beside a sunlit armchair"
                  range={26}
                  className="h-52 rounded-md border border-[#DEC0B8] sm:h-64"
                />
              </div>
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
                  One client, across ongoing sessions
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
        </RevealBlock>

        {/* Quiet Editorial Parallax Interlude between Journey & Use Cases */}
        <RevealBlock className="mb-16">
          <ParallaxFrame
            src="/images/between-sessions.jpg"
            alt="Quiet sunlit therapy room with two empty armchairs facing each other across a woven rug"
            range={38}
            className="h-60 rounded-md border border-[#DEC0B8] sm:h-72 lg:h-80"
          >
            <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-[#141311]/85 via-[#141311]/35 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 z-10 p-5 sm:p-8">
              <p className="font-mono-editorial text-[11px] uppercase tracking-widest text-[#FFB59F]">
                Between Sessions · Continuity
              </p>
              <p className="font-serif-editorial mt-1 max-w-xl text-xl text-[#FDF8F5] sm:text-2xl">
                The room stays steady while the story deepens.
              </p>
            </div>
          </ParallaxFrame>
        </RevealBlock>

        {/* 3. Possible Use Cases (5 Categories · 26 Discoverable Scenarios) */}
        <RevealBlock className="mb-16">
        <section id="use-cases">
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
        </RevealBlock>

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
