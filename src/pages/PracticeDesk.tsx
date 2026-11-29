import {
  ArrowRight,
  BrainCircuit,
  LogIn,
  LogOut,
  RotateCcw,
  ShieldCheck,
  UserCheck,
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

const JOURNEY_STAGES = [
  {
    num: '01',
    title: 'Enter the platform',
    desc: 'Step into a quiet practice desk free of clinical clutter—only your active clients, session notes, and open rooms.',
    badge: 'READY',
  },
  {
    num: '02',
    title: 'Discover AI clients',
    desc: 'Browse clients shaped by real human tensions—hesitation, family expectations, identity, and unspoken boundaries.',
    badge: 'PROFILES',
  },
  {
    num: '03',
    title: 'Choose someone to practise with',
    desc: 'Read only what a therapist would know before the first knock on the door—and listen to their brief voice intro.',
    badge: 'INTAKE',
  },
  {
    num: '04',
    title: 'Enter a voice conversation',
    desc: 'Speak naturally. Experience real pauses, guarded deflections, and the weight of timing your next question.',
    badge: 'VOICE',
  },
  {
    num: '05',
    title: 'Review the session',
    desc: 'Revisit turning points in the transcript, inspect your Gemini practice scorecard, and export a formatted PDF.',
    badge: 'SCORECARD',
  },
  {
    num: '06',
    title: 'Return for another session',
    desc: 'Come back days later. The client remembers what actually happened between you—and brings it into the next meeting.',
    badge: 'CONTINUITY',
  },
];

const PRACTICE_AREAS = [
  {
    title: 'Building relationships',
    items: ['First sessions', 'Hesitant clients', 'Trust-building', 'Clients unsure what they need'],
    highlight: false,
  },
  {
    title: 'Exploring emotions',
    items: ['Emotional awareness', 'Self-worth', 'Family expectations', 'Identity & life transitions'],
    highlight: false,
  },
  {
    title: 'Difficult conversations',
    items: ['Avoidance', 'Resistance', 'Disagreement', 'Silence', 'Boundaries'],
    highlight: false,
  },
  {
    title: 'Continuity',
    items: ['Following up on previous discussions', 'Unresolved concerns', 'Recurring patterns', 'New developments'],
    highlight: true,
  },
  {
    title: 'Conversational skills',
    items: ['Open-ended questions', 'Active listening', 'Reflection', 'Avoiding premature solutions'],
    highlight: false,
  },
];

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
  const [modalTab, setModalTab] = useState<'login' | 'register'>('login');
  const [authError, setAuthError] = useState<string | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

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

  return (
    <div className="min-h-screen bg-[#FDF8F5] text-[#1C1B19]">
      <OnboardingModal
        open={modalOpen}
        initialTab={modalTab}
        onClose={() => setModalOpen(false)}
        onAuthenticated={onAuthenticated}
      />
      {/* Minimal Editorial Header */}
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
              Practice Clients
            </a>
            <a href="#journey" className="transition-colors hover:text-[#E6E2DE]">
              The Journey
            </a>
            <a href="#practice-areas" className="transition-colors hover:text-[#E6E2DE]">
              Clinical Range
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenInspector}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#57423C] px-3 py-1.5 text-[11px] font-bold text-[#DEC0B8] transition-colors hover:border-[#FFB59F] hover:text-[#E6E2DE] sm:px-3.5 sm:text-xs"
            >
              <BrainCircuit className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Memory Inspector</span>
              <span className="sm:hidden">Memory</span>
            </button>
            <a
              href="#clients"
              className="rounded-full bg-[#B84A27] px-3.5 py-1.5 text-[11px] font-bold text-[#FFECE7] transition-colors hover:bg-[#973311] sm:px-4 sm:text-xs"
            >
              Step in
            </a>
          </div>
        </div>
      </header>

      {/* Dark Opening Hero */}
      <section className="relative overflow-hidden border-b border-[#57423C]/40 bg-[#0F0E0C] px-6 py-24 text-[#E6E2DE]">
        <div className="absolute inset-0">
          <img
            src="/images/hero-room.jpg"
            alt="Quiet therapy room with two leather armchairs in late afternoon window light"
            className="h-full w-full object-cover object-center opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0F0E0C] via-[#141311]/75 to-[#141311]/45" />
        </div>
        <div className="relative z-10 mx-auto grid max-w-6xl gap-8 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-8">
            <p className="font-mono-editorial mb-3 text-xs uppercase tracking-widest text-[#FFB59F]">
              Voice AI Practice Environment
            </p>
            <h1 className="font-serif-editorial text-4xl leading-tight tracking-tight text-[#E6E2DE] sm:text-5xl">
              Every conversation opens something.
            </h1>
          </div>
          <div className="border-t border-[#57423C]/60 pt-5 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <p className="text-base leading-relaxed text-[#DEC0B8]">
              A quiet space to practise the conversations that shape a therapist—with clients who
              remember what happened between you across sessions.
            </p>
          </div>
        </div>
      </section>

      {/* Main Warm Ivory Practice Desk */}
      <main className="mx-auto max-w-6xl px-6 py-12">
        {/* Therapist Sign-In / Account Bar */}
        <section className="mb-12 rounded-md border border-[#DEC0B8] bg-white p-6">
          {therapist ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                {therapist.pictureUrl ? (
                  <img
                    src={therapist.pictureUrl}
                    alt={therapist.name}
                    className="h-10 w-10 rounded-full border border-[#DEC0B8]"
                  />
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#FCDCD3] text-[#973311]">
                    <UserCheck className="h-5 w-5" />
                  </div>
                )}
                <div>
                  <div className="text-sm font-bold text-[#1C1B19]">
                    {therapist.name}
                    {therapist.email ? (
                      <span className="ml-2 text-xs font-normal text-[#57423C]">
                        ({therapist.email})
                      </span>
                    ) : null}
                  </div>
                  <div className="font-mono-editorial mt-0.5 text-[11px] uppercase tracking-wider text-[#57423C]">
                    {therapist.trainingLevel || 'Early-career trainee'} ·{' '}
                    {therapist.focusArea || 'General counselling practice'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onResetWorkspace}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#DEC0B8] px-3.5 py-1.5 text-xs font-bold text-[#57423C] transition-colors hover:border-[#BA1A1A] hover:text-[#BA1A1A]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Data
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#8B716A] px-3.5 py-1.5 text-xs font-bold text-[#1C1B19] transition-colors hover:border-[#973311] hover:text-[#973311]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Switch Therapist
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-mono-editorial text-[11px] uppercase tracking-widest text-[#973311]">
                    Therapist Access
                  </p>
                  <h2 className="mt-0.5 font-serif-editorial text-xl text-[#1C1B19]">
                    Sign in to begin live sessions
                  </h2>
                  <p className="mt-1 text-xs text-[#57423C]">
                    You can listen to client voice introductions freely. Sign in so your sessions,
                    transcripts, and scorecards are saved separately for your account.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {config?.googleClientId && <div ref={googleBtnRef} />}
                  <button
                    type="button"
                    onClick={() => {
                      setModalTab('login');
                      setModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#8B716A] bg-white px-4 py-2 text-xs font-bold text-[#1C1B19] transition-colors hover:border-[#973311] hover:text-[#973311]"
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
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#973311] px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#B84A27]"
                  >
                    Create Account
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              {authError && <p className="mt-2 text-xs text-[#BA1A1A]">{authError}</p>}
            </div>
          )}
        </section>

        {/* Practice Clients */}
        <section id="clients" aria-labelledby="clients-heading" className="mb-16">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#973311]">
                Active Caseload
              </p>
              <h2 id="clients-heading" className="mt-1 font-serif-editorial text-3xl text-[#1C1B19]">
                Practice Clients
              </h2>
            </div>
            <span className="text-xs text-[#57423C]">
              Select a client to hear their pre-recorded introduction & begin
            </span>
          </div>

          {loading ? (
            <div className="grid gap-6 sm:grid-cols-2">
              {[0, 1].map((i) => (
                <div
                  key={i}
                  className="h-56 animate-pulse rounded-md border border-[#DEC0B8] bg-white p-6"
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
                  <div>
                    <div className="aspect-[4/3] w-full overflow-hidden bg-[#F2EDE9]">
                      <img
                        src={client.imageUrl}
                        alt={client.name}
                        className="h-full w-full object-cover object-top"
                      />
                    </div>
                    <div className="p-6 pb-0">
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-serif-editorial text-2xl text-[#1C1B19]">
                          {client.name}
                        </h3>
                        <span className="font-mono-editorial text-xs text-[#57423C]">
                          {client.age} · {client.location.toUpperCase()}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-bold text-[#973311]">{client.occupation}</p>
                      <p className="mt-3 text-sm leading-relaxed text-[#57423C]">
                        {client.presentingConcern}
                      </p>
                    </div>
                  </div>

                  <div className="m-6 mt-5 flex items-center justify-between border-t border-[#DEC0B8] pt-4">
                    <div className="font-mono-editorial text-xs text-[#57423C]">
                      {therapist ? (
                        <>
                          <div>
                            {client.sessionCount === 0
                              ? 'NO SESSIONS YET'
                              : `${client.sessionCount} COMPLETED ${
                                  client.sessionCount === 1 ? 'SESSION' : 'SESSIONS'
                                }`}
                          </div>
                          {client.lastSessionDate && (
                            <div className="mt-0.5 text-[11px] text-[#8B716A]">
                              Last: {new Date(client.lastSessionDate).toLocaleDateString()}
                            </div>
                          )}
                        </>
                      ) : (
                        <span>PRE-RECORDED INTRO AVAILABLE</span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectClient(client.id)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#973311] px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#B84A27]"
                    >
                      Open Client
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* 6-Stage Therapist Journey */}
        <section id="journey" className="mb-16">
          <div className="mb-8 grid gap-6 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <p className="font-mono-editorial mb-2 text-xs uppercase tracking-widest text-[#973311]">
                The Therapist&apos;s Journey
              </p>
              <h2 className="font-serif-editorial text-3xl text-[#1C1B19] sm:text-4xl">
                From quiet preparation to the next week&apos;s return.
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-[#57423C] lg:col-span-5">
              Each stage mirrors real clinical rhythm—choosing a client, sitting in the silence,
              and carrying what was said into the next session.
            </p>
          </div>

          <div className="divide-y divide-[#DEC0B8] border-b border-t border-[#DEC0B8]">
            {JOURNEY_STAGES.map((stage) => (
              <div
                key={stage.num}
                className="grid items-center gap-4 py-6 sm:grid-cols-12 sm:gap-6"
              >
                <div className="font-mono-editorial text-sm text-[#973311] sm:col-span-1">
                  {stage.num}
                </div>
                <div className="sm:col-span-4">
                  <h3 className="font-serif-editorial text-xl text-[#1C1B19]">{stage.title}</h3>
                </div>
                <div className="text-sm leading-relaxed text-[#57423C] sm:col-span-5">
                  {stage.desc}
                </div>
                <div className="sm:col-span-2 sm:text-right">
                  <span className="font-mono-editorial inline-block rounded-sm border border-[#DEC0B8] bg-[#F2EDE9] px-2.5 py-1 text-[11px] text-[#57423C]">
                    {stage.badge}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* What Therapists Can Practise */}
        <section id="practice-areas" className="mb-14">
          <div className="mb-8">
            <p className="font-mono-editorial mb-2 text-xs uppercase tracking-widest text-[#973311]">
              Clinical Range
            </p>
            <h2 className="font-serif-editorial text-3xl text-[#1C1B19]">
              What therapists can practise.
            </h2>
          </div>

          <div className="divide-y divide-[#DEC0B8] border-b border-t border-[#DEC0B8]">
            {PRACTICE_AREAS.map((area) => (
              <div
                key={area.title}
                className={`grid items-baseline gap-4 py-6 sm:grid-cols-12 ${
                  area.highlight ? '-mx-4 bg-[#F8F3EF] px-4' : ''
                }`}
              >
                <div className="sm:col-span-4">
                  <h3
                    className={`font-serif-editorial text-xl ${
                      area.highlight ? 'text-[#973311]' : 'text-[#1C1B19]'
                    }`}
                  >
                    {area.title}
                  </h3>
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-[#57423C] sm:col-span-8">
                  {area.items.map((item, idx) => (
                    <span key={item} className="inline-flex items-center gap-5">
                      <span>{item}</span>
                      {idx < area.items.length - 1 && (
                        <span aria-hidden="true" className="text-[#DEC0B8]">
                          ·
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <footer className="flex items-start gap-3 rounded-md border border-[#DEC0B8] bg-[#F8F3EF] p-5 text-xs leading-relaxed text-[#57423C]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#973311]" />
          <div>
            <strong className="font-bold text-[#1C1B19]">Simulated training environment.</strong>{' '}
            All clients are fictional AI simulations. Do not enter real patient or clinical data.
            Practice scorecards offer formative reflection and do not replace professional
            supervision.
          </div>
        </footer>
      </main>
    </div>
  );
}
