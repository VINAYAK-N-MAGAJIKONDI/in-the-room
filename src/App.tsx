import { useEffect, useState } from 'react';
import type {
  ClientProfile as ClientProfileType,
  ClientSummaryCard,
  PublicAppConfig,
  SessionMode,
  SessionRecord,
  TherapistProfile,
} from '../shared/types';
import {
  createSession,
  deleteWorkspaceData,
  fetchAppConfig,
  fetchClientDetail,
  fetchClients,
} from './lib/api';
import {
  clearStoredTherapist,
  getStoredTherapist,
  resetWorkspaceId,
  setStoredTherapist,
  setWorkspaceId,
} from './lib/workspace';
import { ClientProfile } from './pages/ClientProfile';
import { MemoryInspector } from './pages/MemoryInspector';
import { PracticeDesk } from './pages/PracticeDesk';
import { SessionReview } from './pages/SessionReview';
import { SessionRoom } from './pages/SessionRoom';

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

export function App() {
  const [view, setView] = useState<ViewState>({ name: 'desk' });
  const [config, setConfig] = useState<PublicAppConfig | null>(null);
  const [clients, setClients] = useState<ClientSummaryCard[]>([]);
  const [therapist, setTherapist] = useState<TherapistProfile | null>(() => getStoredTherapist());
  const [loadingDesk, setLoadingDesk] = useState(true);
  const [clientDetail, setClientDetail] = useState<{
    client: ClientProfileType;
    sessions: SessionRecord[];
  } | null>(null);
  const [startingSession, setStartingSession] = useState(false);

  async function loadDesk() {
    setLoadingDesk(true);
    try {
      const [cfg, cls] = await Promise.all([fetchAppConfig(), fetchClients()]);
      setConfig(cfg);
      setClients(cls.clients);
    } finally {
      setLoadingDesk(false);
    }
  }

  useEffect(() => {
    void loadDesk();
  }, []);

  async function openClient(clientId: string) {
    const detail = await fetchClientDetail(clientId);
    setClientDetail(detail);
    setView({ name: 'client', clientId });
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

  function handleAuthenticated(nextTherapist: TherapistProfile, workspaceId: string) {
    setWorkspaceId(workspaceId);
    setStoredTherapist(nextTherapist);
    setTherapist(nextTherapist);
    setClientDetail(null);
    void loadDesk();
  }

  function handleSignOut() {
    clearStoredTherapist();
    resetWorkspaceId();
    setTherapist(null);
    setClientDetail(null);
    void loadDesk();
  }

  if (view.name === 'inspector') {
    return <MemoryInspector onBack={() => setView({ name: 'desk' })} />;
  }

  if (view.name === 'session') {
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
        onBackToClient={() => openClient(view.clientId)}
        onSelectSession={(sid) => setView({ name: 'review', clientId: view.clientId, sessionId: sid })}
        onStartNextSession={() => openClient(view.clientId)}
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
        onStartSession={(mode) => handleStartSession(clientDetail.client.id, mode)}
        onReviewSession={(sid) =>
          setView({ name: 'review', clientId: clientDetail.client.id, sessionId: sid })
        }
      />
    );
  }

  return (
    <PracticeDesk
      clients={clients}
      config={config}
      therapist={therapist}
      loading={loadingDesk}
      onSelectClient={(id) => void openClient(id)}
      onOpenInspector={() => setView({ name: 'inspector' })}
      onResetWorkspace={() => void handleResetWorkspace()}
      onAuthenticated={handleAuthenticated}
      onSignOut={handleSignOut}
    />
  );
}
