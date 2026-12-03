import { ArrowRight, BookOpen, BrainCircuit, RotateCcw, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BRAND } from '../shared/brand';
import type {
  ClientProfile as ClientProfileType,
  ClientSummaryCard,
  PublicAppConfig,
  SessionMode,
  SessionRecord,
  TherapistProfile,
} from '../shared/types';
import { AppShell, type NavTab } from './components/AppShell';
import {
  bootstrapAdmin,
  createSession,
  deleteWorkspaceData,
  fetchAppConfig,
  fetchClientDetail,
  fetchClients,
  fetchCurrentUser,
  fetchMySessions,
  logoutUser,
} from './lib/api';
import {
  clearStoredTherapist,
  getStoredTherapist,
  resetWorkspaceId,
  setStoredTherapist,
  setWorkspaceId,
} from './lib/workspace';
import { AdminDashboard } from './pages/AdminDashboard';
import { ClientProfile } from './pages/ClientProfile';
import { MemoryInspector } from './pages/MemoryInspector';
import { PerceptionLab } from './pages/PerceptionLab';
import { PerformanceProfile } from './pages/PerformanceProfile';
import { PracticeDesk } from './pages/PracticeDesk';
import { SessionReview } from './pages/SessionReview';
import { SessionRoom } from './pages/SessionRoom';
import { SupervisorDashboard } from './pages/SupervisorDashboard';
import { TextSessionRoom } from './pages/TextSessionRoom';

type ViewState =
  | { name: 'desk' }
  | { name: 'client'; clientId: string }
  | {
      name: 'session';
      client: ClientProfileType;
      session: SessionRecord;
      systemPrompt: string;
      firstMessage: string;
      loadedMemoryCount: number;
    }
  | { name: 'review'; clientId: string; sessionId: string }
  | { name: 'inspector' };

function defaultTabForRole(role: TherapistProfile['role']): NavTab {
  if (role === 'admin') return 'admin-overview';
  if (role === 'supervisor') return 'sup-overview';
  return 'overview';
}

export function App() {
  const [view, setView] = useState<ViewState>({ name: 'desk' });
  const [config, setConfig] = useState<(PublicAppConfig & { hasAdminAccount?: boolean }) | null>(
    null
  );
  const [clients, setClients] = useState<ClientSummaryCard[]>([]);
  const [therapist, setTherapist] = useState<TherapistProfile | null>(() => getStoredTherapist());
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    const stored = getStoredTherapist();
    return stored ? defaultTabForRole(stored.role) : 'overview';
  });
  const [loadingDesk, setLoadingDesk] = useState(true);
  const [clientDetail, setClientDetail] = useState<{
    client: ClientProfileType;
    sessions: SessionRecord[];
  } | null>(null);
  const [mySessions, setMySessions] = useState<
    Awaited<ReturnType<typeof fetchMySessions>>['sessions']
  >([]);
  const [perceptionSeed, setPerceptionSeed] = useState<string>('');
  const [startingSession, setStartingSession] = useState(false);

  // Admin bootstrap state (when no admin exists yet)
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminStatus, setAdminStatus] = useState<string | null>(null);

  async function loadDesk() {
    setLoadingDesk(true);
    try {
      const [cfg, cls, me] = await Promise.all([
        fetchAppConfig(),
        fetchClients(),
        fetchCurrentUser().catch(() => ({ user: null })),
      ]);
      setConfig(cfg);
      setClients(cls.clients);
      if (me.user) {
        setTherapist(me.user);
        setStoredTherapist(me.user);
        if (me.workspaceId) setWorkspaceId(me.workspaceId);
      }
    } finally {
      setLoadingDesk(false);
    }
  }

  useEffect(() => {
    void loadDesk();
  }, []);

  useEffect(() => {
    if (therapist && view.name === 'desk' && (activeTab === 'sessions' || activeTab === 'overview')) {
      void fetchMySessions()
        .then((res) => setMySessions(res.sessions))
        .catch(() => {});
    }
  }, [therapist, activeTab, view.name]);

  async function openClient(clientId: string) {
    const detail = await fetchClientDetail(clientId);
    setClientDetail(detail);
    setView({ name: 'client', clientId });
  }

  async function openReview(clientId: string, sessionId: string) {
    const detail = await fetchClientDetail(clientId);
    setClientDetail(detail);
    setView({ name: 'review', clientId, sessionId });
  }

  async function handleStartSession(clientId: string, mode: SessionMode) {
    setStartingSession(true);
    try {
      const res = await createSession(clientId, mode, therapist?.id);
      const client =
        clientDetail?.client.id === clientId
          ? clientDetail.client
          : (await fetchClientDetail(clientId)).client;

      setView({
        name: 'session',
        client,
        session: res.session,
        systemPrompt: res.context.systemPrompt,
        firstMessage: res.context.firstMessage,
        loadedMemoryCount: res.context.loadedMemoryCount,
      });
    } finally {
      setStartingSession(false);
    }
  }

  async function handleResetWorkspace() {
    await deleteWorkspaceData().catch(() => {});
    resetWorkspaceId();
    setClientDetail(null);
    await loadDesk();
  }

  function handleAuthenticated(nextUser: TherapistProfile, workspaceId: string) {
    setWorkspaceId(workspaceId);
    setStoredTherapist(nextUser);
    setTherapist(nextUser);
    setActiveTab(defaultTabForRole(nextUser.role));
    setClientDetail(null);
    setView({ name: 'desk' });
    void loadDesk();
  }

  async function handleSignOut() {
    await logoutUser().catch(() => {});
    clearStoredTherapist();
    resetWorkspaceId();
    setTherapist(null);
    setClientDetail(null);
    setView({ name: 'desk' });
    void loadDesk();
  }

  // Full-screen views
  if (view.name === 'inspector') {
    return <MemoryInspector onBack={() => setView({ name: 'desk' })} />;
  }

  if (view.name === 'session') {
    if (view.session.mode === 'text' || view.session.modality === 'text') {
      return (
        <TextSessionRoom
          client={view.client}
          session={view.session}
          firstMessage={view.firstMessage}
          loadedMemoryCount={view.loadedMemoryCount}
          onSessionEnded={async (sessionId) => {
            const detail = await fetchClientDetail(view.client.id);
            setClientDetail(detail);
            setView({ name: 'review', clientId: view.client.id, sessionId });
          }}
        />
      );
    }
    return (
      <SessionRoom
        client={view.client}
        session={view.session}
        systemPrompt={view.systemPrompt}
        firstMessage={view.firstMessage}
        loadedMemoryCount={view.loadedMemoryCount}
        config={config}
        onSessionEnded={async (sessionId) => {
          const detail = await fetchClientDetail(view.client.id);
          setClientDetail(detail);
          setView({ name: 'review', clientId: view.client.id, sessionId });
        }}
      />
    );
  }

  if (view.name === 'review' && clientDetail) {
    return (
      <SessionReview
        client={clientDetail.client}
        therapist={therapist}
        sessionId={view.sessionId}
        allSessions={clientDetail.sessions}
        onBackToClient={() => {
          if (therapist?.role === 'supervisor' || therapist?.role === 'admin') {
            setView({ name: 'desk' });
          } else {
            void openClient(view.clientId);
          }
        }}
        onSelectSession={(sid) =>
          setView({ name: 'review', clientId: view.clientId, sessionId: sid })
        }
        onStartNextSession={() => void openClient(view.clientId)}
        onOpenPerceptionLab={(initialMsg) => {
          setPerceptionSeed(initialMsg || '');
          setActiveTab('perception');
          setView({ name: 'desk' });
        }}
      />
    );
  }

  if (view.name === 'client' && clientDetail) {
    return (
      <ClientProfile
        client={clientDetail.client}
        sessions={clientDetail.sessions}
        config={config}
        therapist={therapist}
        starting={startingSession}
        onBack={() => {
          void loadDesk();
          setView({ name: 'desk' });
        }}
        onRequireSignIn={() => {
          setView({ name: 'desk' });
        }}
        onStartSession={(mode) => void handleStartSession(clientDetail.client.id, mode)}
        onReviewSession={(sid) =>
          setView({ name: 'review', clientId: clientDetail.client.id, sessionId: sid })
        }
      />
    );
  }

  // Guest Landing Page
  if (!therapist) {
    return (
      <PracticeDesk
        clients={clients}
        config={config}
        therapist={null}
        loading={loadingDesk}
        onSelectClient={(id) => void openClient(id)}
        onOpenInspector={() => setView({ name: 'inspector' })}
        onResetWorkspace={() => void handleResetWorkspace()}
        onAuthenticated={handleAuthenticated}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  // Signed-in Role-Based Workspace
  return (
    <AppShell
      user={therapist}
      activeTab={activeTab}
      onSelectTab={(tab) => setActiveTab(tab)}
      onSignOut={() => void handleSignOut()}
      onNavigateLink={(linkView, linkId) => {
        if (linkView === 'review' && linkId) {
          void fetchMySessions().then((res) => {
            const match = res.sessions.find((s) => s.id === linkId);
            if (match) void openReview(match.clientId, match.id);
          });
        } else if (linkView === 'supervisor-session' && linkId) {
          setActiveTab('sup-reviews');
        } else if (linkView === 'supervisor-therapist') {
          setActiveTab('sup-therapists');
        }
      }}
    >
      {/* ADMIN VIEWS */}
      {activeTab === 'admin-overview' && <AdminDashboard section="overview" />}
      {activeTab === 'admin-supervisors' && <AdminDashboard section="supervisors" />}
      {activeTab === 'admin-therapists' && <AdminDashboard section="therapists" />}
      {activeTab === 'admin-clients' && <AdminDashboard section="clients" />}
      {activeTab === 'admin-sessions' && <AdminDashboard section="sessions" />}
      {activeTab === 'admin-audit' && <AdminDashboard section="audit" />}

      {/* SUPERVISOR VIEWS */}
      {activeTab === 'sup-overview' && (
        <SupervisorDashboard
          section="overview"
          onOpenSessionReview={(cid, sid) => void openReview(cid, sid)}
        />
      )}
      {activeTab === 'sup-therapists' && (
        <SupervisorDashboard
          section="therapists"
          onOpenSessionReview={(cid, sid) => void openReview(cid, sid)}
        />
      )}
      {activeTab === 'sup-reviews' && (
        <SupervisorDashboard
          section="reviews"
          onOpenSessionReview={(cid, sid) => void openReview(cid, sid)}
        />
      )}

      {/* THERAPIST / SHARED PRACTICE VIEWS */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <header className="border-b border-[#DDD5CC] pb-5">
            <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#9A3B1B]">
              {BRAND.name} · Therapist Workspace
            </p>
            <h1 className="mt-1 font-serif-editorial text-2xl text-[#171614] sm:text-3xl">
              Welcome back, {therapist.name}
            </h1>
            <p className="mt-1 text-xs text-[#5A4F48]">
              {therapist.trainingLevel || 'Early-career trainee'} · Focus:{' '}
              {therapist.focusArea || 'Active listening & continuity'}
            </p>
          </header>

          <div className="grid gap-4 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => setActiveTab('clients')}
              className="rounded-lg border border-[#DDD5CC] bg-white p-5 text-left transition-colors hover:border-[#9A3B1B]"
            >
              <p className="font-mono-editorial text-[10px] uppercase tracking-wider text-[#9A3B1B]">
                Voice &amp; Text Practice
              </p>
              <p className="mt-1 font-serif-editorial text-xl text-[#171614]">
                {clients.length} AI Clients Ready
              </p>
              <p className="mt-1 text-xs text-[#5A4F48]">
                Start a 60-min voice call or text session with persistent memory.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('performance')}
              className="rounded-lg border border-[#DDD5CC] bg-white p-5 text-left transition-colors hover:border-[#9A3B1B]"
            >
              <p className="font-mono-editorial text-[10px] uppercase tracking-wider text-[#1D5C63]">
                Competency Profile
              </p>
              <p className="mt-1 font-serif-editorial text-xl text-[#171614]">
                {mySessions.filter((s) => s.status === 'ended').length} Completed Sessions
              </p>
              <p className="mt-1 text-xs text-[#5A4F48]">
                View your 12-competency overall score, trends, and supervisor feedback.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('perception')}
              className="rounded-lg border border-[#DDD5CC] bg-white p-5 text-left transition-colors hover:border-[#9A3B1B]"
            >
              <p className="font-mono-editorial text-[10px] uppercase tracking-wider text-[#9A3B1B]">
                Communication Training
              </p>
              <p className="mt-1 font-serif-editorial text-xl text-[#171614]">
                Message Perception Lab
              </p>
              <p className="mt-1 text-xs text-[#5A4F48]">
                Test how identical text messages land differently across clients.
              </p>
            </button>
          </div>

          <section>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-serif-editorial text-xl text-[#171614]">AI Practice Clients</h2>
              <button
                type="button"
                onClick={() => setActiveTab('clients')}
                className="text-xs font-bold text-[#9A3B1B] hover:underline"
              >
                View all
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {clients.map((cl) => (
                <article
                  key={cl.id}
                  className="flex flex-col justify-between rounded-lg border border-[#DDD5CC] bg-white p-4"
                >
                  <div className="flex items-start gap-3">
                    <img
                      src={cl.imageUrl}
                      alt={cl.name}
                      className="h-14 w-14 shrink-0 rounded-md object-cover object-top"
                    />
                    <div>
                      <h3 className="font-serif-editorial text-lg text-[#171614]">{cl.name}</h3>
                      <p className="text-[11px] font-bold text-[#9A3B1B]">{cl.occupation}</p>
                      <p className="font-mono-editorial text-[10px] uppercase text-[#5A4F48]">
                        {cl.preferredModality} · {cl.difficultyLevel}
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-[#5A4F48]">
                    {cl.presentingConcern}
                  </p>
                  <div className="mt-4 flex items-center justify-between border-t border-[#DDD5CC] pt-3">
                    <span className="font-mono-editorial text-[10px] text-[#5A4F48]">
                      {cl.sessionCount} SESSION(S)
                    </span>
                    <button
                      type="button"
                      onClick={() => void openClient(cl.id)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#9A3B1B] px-3 py-1 text-xs font-bold text-white"
                    >
                      Open
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {activeTab === 'clients' && (
        <div className="space-y-6">
          <header className="border-b border-[#DDD5CC] pb-4">
            <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#9A3B1B]">
              Simulated Caseload
            </p>
            <h1 className="mt-1 font-serif-editorial text-2xl text-[#171614] sm:text-3xl">
              AI Client Profiles
            </h1>
            <p className="mt-1 text-xs text-[#5A4F48]">
              Select any client to review their background and start a Voice or Text session.
            </p>
          </header>

          <div className="grid gap-5 sm:grid-cols-2">
            {clients.map((cl) => (
              <article
                key={cl.id}
                className="overflow-hidden rounded-lg border border-[#DDD5CC] bg-white"
              >
                <div className="grid sm:grid-cols-12">
                  <div className="aspect-square overflow-hidden bg-[#F2EDE7] sm:col-span-5 sm:aspect-auto sm:h-full">
                    <img
                      src={cl.imageUrl}
                      alt={cl.name}
                      className="h-full w-full object-cover object-top"
                    />
                  </div>
                  <div className="flex flex-col justify-between p-4 sm:col-span-7 sm:p-5">
                    <div>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h2 className="font-serif-editorial text-2xl text-[#171614]">{cl.name}</h2>
                        <span className="font-mono-editorial text-[10px] text-[#5A4F48]">
                          {cl.age} · {cl.location.toUpperCase()}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-bold text-[#9A3B1B]">{cl.occupation}</p>
                      <p className="mt-2 text-xs leading-relaxed text-[#5A4F48]">
                        {cl.presentingConcern}
                      </p>
                      <p className="mt-2 text-[11px] text-[#1D5C63]">
                        Style: {cl.communicationStyle}
                      </p>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-[#DDD5CC] pt-3">
                      <span className="font-mono-editorial text-[10px] uppercase text-[#5A4F48]">
                        {cl.preferredModality === 'text' ? 'TEXT-FIRST' : 'VOICE & TEXT'} ·{' '}
                        {cl.sessionCount} DONE
                      </span>
                      <button
                        type="button"
                        onClick={() => void openClient(cl.id)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#9A3B1B] px-4 py-1.5 text-xs font-bold text-white"
                      >
                        Open Client
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'sessions' && (
        <div className="space-y-4">
          <header className="border-b border-[#DDD5CC] pb-4">
            <h1 className="font-serif-editorial text-2xl text-[#171614]">My Practice Sessions</h1>
          </header>
          <div className="rounded-lg border border-[#DDD5CC] bg-white p-5">
            {mySessions.length === 0 ? (
              <p className="text-xs text-[#5A4F48]">
                No sessions recorded yet. Open an AI client to begin your first voice or text
                session.
              </p>
            ) : (
              <div className="divide-y divide-[#DDD5CC]">
                {mySessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#171614]">
                        {s.clientName} · Session {String(s.sessionNumber).padStart(2, '0')} (
                        {s.modality})
                      </p>
                      <p className="text-[11px] text-[#5A4F48]">
                        {new Date(s.startedAt).toLocaleString()} ·{' '}
                        {s.lifecycleStatus.replace(/_/g, ' ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      {s.overallScore !== null && (
                        <span className="font-mono-editorial font-bold text-[#9A3B1B]">
                          {s.overallScore}/100
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void openReview(s.clientId, s.id)}
                        className="rounded-full border border-[#DDD5CC] px-3 py-1 font-bold text-[#171614] hover:border-[#9A3B1B]"
                      >
                        Review
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'performance' && (
        <PerformanceProfile
          onOpenSession={(cid, sid) => void openReview(cid, sid)}
          onSelectClient={(cid) => void openClient(cid)}
        />
      )}

      {activeTab === 'perception' && <PerceptionLab initialMessage={perceptionSeed} />}

      {activeTab === 'resources' && (
        <div className="space-y-4">
          <header className="border-b border-[#DDD5CC] pb-4">
            <h1 className="font-serif-editorial text-2xl text-[#171614]">Learning Resources</h1>
          </header>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-[#DDD5CC] bg-white p-5 text-xs">
              <div className="flex items-center gap-2 font-bold text-[#171614]">
                <BookOpen className="h-4 w-4 text-[#9A3B1B]" />
                60-Minute Voice Session Structure
              </div>
              <p className="mt-2 leading-relaxed text-[#5A4F48]">
                All voice simulations enforce a strict 60-minute boundary with 5-minute and
                1-minute pacing cues, helping trainees practise grounded session closure.
              </p>
            </div>
            <div className="rounded-lg border border-[#DDD5CC] bg-white p-5 text-xs">
              <div className="flex items-center gap-2 font-bold text-[#171614]">
                <ShieldCheck className="h-4 w-4 text-[#1D5C63]" />
                Simulated Training Scope
              </div>
              <p className="mt-2 leading-relaxed text-[#5A4F48]">
                AI evaluations offer formative reflection across 12 competencies and are never a
                substitute for clinical supervision or professional licensure assessment.
              </p>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'settings' && (
        <div className="space-y-6">
          <header className="border-b border-[#DDD5CC] pb-4">
            <h1 className="font-serif-editorial text-2xl text-[#171614]">Workspace Settings</h1>
          </header>

          <div className="grid gap-5 sm:grid-cols-2">
            <div className="rounded-lg border border-[#DDD5CC] bg-white p-5 text-xs">
              <h2 className="font-serif-editorial text-lg text-[#171614]">Account & Tools</h2>
              <p className="mt-2 text-[#5A4F48]">
                Signed in as <strong>{therapist.name}</strong> ({therapist.role}).
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setView({ name: 'inspector' })}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#DDD5CC] px-3.5 py-1.5 font-bold text-[#171614] hover:border-[#9A3B1B]"
                >
                  <BrainCircuit className="h-3.5 w-3.5" />
                  Memory Inspector
                </button>
                <button
                  type="button"
                  onClick={() => void handleResetWorkspace()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#DDD5CC] px-3.5 py-1.5 font-bold text-[#BA1A1A] hover:border-[#BA1A1A]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Practice Data
                </button>
              </div>
            </div>

            {config && !config.hasAdminAccount && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setAdminStatus(null);
                  try {
                    const res = await bootstrapAdmin({
                      name: therapist.name,
                      email: adminEmail,
                      password: adminPassword,
                    });
                    handleAuthenticated(res.therapist, res.workspaceId);
                  } catch (err) {
                    setAdminStatus(
                      err instanceof Error ? err.message : 'Admin bootstrap failed.'
                    );
                  }
                }}
                className="rounded-lg border border-[#DDD5CC] bg-white p-5 text-xs"
              >
                <h2 className="font-serif-editorial text-lg text-[#171614]">
                  Bootstrap Initial Platform Admin
                </h2>
                <p className="mt-1 text-[#5A4F48]">
                  No administrator account exists yet. Create the first admin to manage
                  supervisors and therapists.
                </p>
                <div className="mt-3 space-y-2">
                  <input
                    required
                    type="email"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="admin@cairnclinical.org"
                    className="w-full rounded border border-[#DDD5CC] px-3 py-1.5"
                  />
                  <input
                    required
                    minLength={8}
                    type="password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Admin password (min 8 chars)"
                    className="w-full rounded border border-[#DDD5CC] px-3 py-1.5"
                  />
                  {adminStatus && <p className="text-[#BA1A1A]">{adminStatus}</p>}
                  <button
                    type="submit"
                    className="rounded-full bg-[#171614] px-4 py-1.5 font-bold text-white"
                  >
                    Create Platform Admin
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
