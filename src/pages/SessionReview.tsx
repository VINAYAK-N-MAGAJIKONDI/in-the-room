import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  Play,
  RefreshCw,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  ClientProfile,
  SessionDetail,
  SessionRecord,
  TherapistProfile,
} from '../../shared/types';
import { fetchSessionDetail, processSessionMemory } from '../lib/api';

interface SessionReviewProps {
  client: ClientProfile;
  therapist: TherapistProfile | null;
  sessionId: string;
  allSessions: SessionRecord[];
  onBackToClient: () => void;
  onSelectSession: (sessionId: string) => void;
  onStartNextSession: () => void;
}

export function SessionReview({
  client,
  therapist,
  sessionId,
  allSessions,
  onBackToClient,
  onSelectSession,
  onStartNextSession,
}: SessionReviewProps) {
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadDetail() {
    try {
      const res = await fetchSessionDetail(sessionId);
      setDetail(res.session);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load session.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    void loadDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  useEffect(() => {
    if (!detail || (detail.memoryStatus !== 'pending' && detail.memoryStatus !== 'processing')) {
      return;
    }
    const timer = window.setInterval(() => {
      void loadDetail();
    }, 1500);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.memoryStatus, sessionId]);

  async function handleRetryMemory() {
    setRetrying(true);
    try {
      await processSessionMemory(sessionId);
    } catch {
      // status updates via loadDetail
    } finally {
      await loadDetail();
      setRetrying(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-12 text-sm text-[#57423C]">
        Loading session review...
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-12">
        <button
          type="button"
          onClick={onBackToClient}
          className="mb-6 inline-flex items-center gap-1.5 text-sm font-bold text-[#57423C]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to {client.name}
        </button>
        <div className="rounded-md border border-[#BA1A1A]/40 bg-white p-6 text-sm text-[#BA1A1A]">
          {error || 'Session not found.'}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FDF8F5] text-[#1C1B19]">
      <header className="border-b border-[#DEC0B8] bg-[#F8F3EF] px-4 py-2.5 sm:px-6 sm:py-0">
        <div className="mx-auto flex min-h-12 max-w-6xl flex-wrap items-center justify-between gap-2.5 sm:h-16 sm:flex-nowrap sm:gap-4">
          <button
            type="button"
            onClick={onBackToClient}
            className="inline-flex items-center gap-1.5 py-1 text-xs font-bold text-[#57423C] transition-colors hover:text-[#973311] sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            <span>Back to {client.name}</span>
          </button>

          <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto sm:gap-2.5">
            {allSessions.length > 1 && (
              <select
                aria-label="Switch session"
                value={sessionId}
                onChange={(e) => onSelectSession(e.target.value)}
                className="max-w-[155px] flex-1 rounded-full border border-[#DEC0B8] bg-white px-3 py-1.5 text-xs font-bold text-[#1C1B19] sm:max-w-none sm:flex-none sm:px-3.5"
              >
                {allSessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    Session {String(s.sessionNumber).padStart(2, '0')} (
                    {new Date(s.startedAt).toLocaleDateString()})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={async () => {
                const { exportSessionPdf } = await import('../lib/pdfExport');
                exportSessionPdf(detail, client, therapist);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#8B716A] bg-white px-3.5 py-1.5 text-xs font-bold text-[#1C1B19] transition-colors hover:border-[#973311] hover:text-[#973311] sm:px-4"
            >
              <Download className="h-3.5 w-3.5" />
              Export PDF
            </button>
            <button
              type="button"
              onClick={onStartNextSession}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#973311] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#B84A27] sm:px-4"
            >
              <Play className="h-3.5 w-3.5" />
              Next Session
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <header className="mb-6 border-b border-[#DEC0B8] pb-5 sm:mb-8 sm:pb-6">
          <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#973311]">
            Session Review
          </p>
          <h1 className="mt-1 font-serif-editorial text-2xl text-[#1C1B19] sm:text-4xl">
            {client.name} — Session {String(detail.sessionNumber).padStart(2, '0')}
          </h1>
          <div className="font-mono-editorial mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#57423C] sm:mt-3 sm:text-xs">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              {new Date(detail.startedAt).toLocaleString()}
            </span>
            {detail.durationSeconds !== null && (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                {Math.floor(detail.durationSeconds / 60)}m {detail.durationSeconds % 60}s
              </span>
            )}
            {therapist && <span>THERAPIST: {therapist.name.toUpperCase()}</span>}
          </div>
        </header>

        {/* Gemini Practice Scorecard */}
        {detail.scorecard && (
          <section className="mb-6 rounded-md border border-[#DEC0B8] bg-white p-5 sm:mb-10 sm:p-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#DEC0B8] pb-4">
              <div>
                <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#973311]">
                  Gemini Session Analysis
                </p>
                <h2 className="mt-0.5 font-serif-editorial text-xl text-[#1C1B19] sm:text-2xl">
                  Practice Reflection & Scorecard
                </h2>
              </div>
              <span className="font-mono-editorial text-[10px] text-[#57423C] sm:text-[11px]">
                FORMATIVE FEEDBACK · NOT A CLINICAL EVALUATION
              </span>
            </div>

            <p className="mt-5 text-sm leading-relaxed text-[#1C1B19]">
              {detail.scorecard.overallImpression}
            </p>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {detail.scorecard.dimensions.map((dim) => (
                <div
                  key={dim.name}
                  className="rounded border border-[#DEC0B8] bg-[#FDF8F5] p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#1C1B19]">{dim.name}</span>
                    <span className="font-mono-editorial rounded-sm bg-[#FCDCD3] px-2 py-0.5 text-xs font-medium text-[#973311]">
                      {dim.score} / 5
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#57423C]">{dim.observation}</p>
                </div>
              ))}
            </div>

            <div className="mt-6 grid gap-6 border-t border-[#DEC0B8] pt-5 sm:grid-cols-2">
              <div>
                <h3 className="font-mono-editorial text-xs uppercase tracking-wider text-[#005C7A]">
                  Observed Strengths
                </h3>
                <ul className="mt-2 space-y-1.5 text-xs text-[#1C1B19]">
                  {detail.scorecard.strengths.map((s) => (
                    <li key={s}>• {s}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-mono-editorial text-xs uppercase tracking-wider text-[#973311]">
                  Areas to Experiment With
                </h3>
                <ul className="mt-2 space-y-1.5 text-xs text-[#1C1B19]">
                  {detail.scorecard.growthAreas.map((g) => (
                    <li key={g}>• {g}</li>
                  ))}
                </ul>
              </div>
            </div>

            {detail.scorecard.nextSessionFocus && (
              <div className="mt-5 rounded border border-[#DEC0B8] bg-[#F8F3EF] p-4 text-xs text-[#1C1B19]">
                <strong className="font-bold text-[#973311]">Next Session Focus: </strong>
                {detail.scorecard.nextSessionFocus}
              </div>
            )}
          </section>
        )}

        <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
          {/* Transcript (second on mobile so Summary & Memory appear first, first on desktop) */}
          <section className="order-2 space-y-3 sm:space-y-4 lg:order-1 lg:col-span-8">
            <h2 className="font-serif-editorial text-xl text-[#1C1B19] sm:text-2xl">
              Conversation Transcript
            </h2>
            <div className="space-y-4 rounded-md border border-[#DEC0B8] bg-white p-4 sm:p-6">
              {detail.transcript.length === 0 ? (
                <p className="text-sm text-[#57423C]">No messages recorded in this session.</p>
              ) : (
                detail.transcript.map((m) => (
                  <div
                    key={m.id}
                    className={`border-b border-[#DEC0B8]/60 pb-4 last:border-b-0 last:pb-0 ${
                      m.speaker === 'client' ? 'border-l-2 border-l-[#B84A27] pl-4' : ''
                    }`}
                  >
                    <div className="font-mono-editorial mb-1 flex items-center justify-between text-[11px]">
                      <span
                        className={m.speaker === 'therapist' ? 'text-[#973311]' : 'text-[#57423C]'}
                      >
                        {m.speaker === 'therapist' ? 'THERAPIST' : client.name.toUpperCase()}
                      </span>
                      <span className="text-[#8B716A]">TURN {m.turnIndex + 1}</span>
                    </div>
                    <p className="text-sm leading-relaxed text-[#1C1B19]">{m.content}</p>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Summary & Memory Updates (first on mobile for quick glance) */}
          <aside className="order-1 space-y-5 sm:space-y-6 lg:order-2 lg:col-span-4">
            <div className="rounded-md border border-[#DEC0B8] bg-white p-4 sm:p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-serif-editorial text-xl text-[#1C1B19]">Summary & Memory</h2>
                {detail.memoryStatus === 'completed' && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#005C7A]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Saved
                  </span>
                )}
                {(detail.memoryStatus === 'pending' || detail.memoryStatus === 'processing') && (
                  <span className="inline-flex items-center gap-1 text-xs text-[#57423C]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Analysing...
                  </span>
                )}
                {detail.memoryStatus === 'failed' && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#BA1A1A]">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Failed
                  </span>
                )}
              </div>

              {detail.memoryStatus === 'failed' && (
                <div className="mt-3 space-y-2 rounded border border-[#BA1A1A]/40 bg-[#FFDAD6]/40 p-3 text-xs text-[#93000A]">
                  <p>{detail.memoryError || 'Session analysis failed.'}</p>
                  <button
                    type="button"
                    disabled={retrying}
                    onClick={handleRetryMemory}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#BA1A1A] px-3.5 py-1.5 font-bold text-white"
                  >
                    <RefreshCw className="h-3 w-3" />
                    {retrying ? 'Retrying...' : 'Retry Analysis'}
                  </button>
                </div>
              )}

              {detail.summary && (
                <div className="mt-4 space-y-4 text-xs">
                  <div>
                    <h3 className="font-mono-editorial uppercase tracking-wider text-[#57423C]">
                      Summary
                    </h3>
                    <p className="mt-1.5 leading-relaxed text-[#1C1B19]">
                      {detail.summary.summaryText}
                    </p>
                  </div>

                  {detail.summary.topics.length > 0 && (
                    <div>
                      <h3 className="font-mono-editorial uppercase tracking-wider text-[#57423C]">
                        Topics Discussed
                      </h3>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {detail.summary.topics.map((t) => (
                          <span
                            key={t}
                            className="rounded-sm border border-[#DEC0B8] bg-[#F2EDE9] px-2 py-0.5 text-[#1C1B19]"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {detail.summary.unresolved.length > 0 && (
                    <div>
                      <h3 className="font-mono-editorial uppercase tracking-wider text-[#57423C]">
                        Unresolved Threads
                      </h3>
                      <ul className="mt-1.5 space-y-1 text-[#1C1B19]">
                        {detail.summary.unresolved.map((u) => (
                          <li key={u}>• {u}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-md border border-[#DEC0B8] bg-white p-4 sm:p-6">
              <h2 className="font-serif-editorial text-xl text-[#1C1B19]">
                Extracted Memories ({detail.extractedMemories.length})
              </h2>
              {detail.extractedMemories.length === 0 ? (
                <p className="mt-2 text-xs text-[#57423C]">No structured memories recorded yet.</p>
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {detail.extractedMemories.map((m) => (
                    <li
                      key={m.id}
                      className="rounded border border-[#DEC0B8] bg-[#FDF8F5] p-3 text-xs"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="font-mono-editorial font-medium text-[#973311]">
                          {m.memoryType.replace(/_/g, ' ')}
                        </span>
                        <span className="rounded-sm border border-[#DEC0B8] bg-white px-1.5 py-0.5 text-[10px] text-[#57423C]">
                          {m.confidence}
                        </span>
                      </div>
                      <p className="leading-relaxed text-[#1C1B19]">{m.content}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
