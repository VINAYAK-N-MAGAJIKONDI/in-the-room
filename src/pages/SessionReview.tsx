import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  MessageSquareText,
  Play,
  RefreshCw,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { CLIENT_LIST } from '../../shared/clients';
import type {
  ClientProfile,
  SessionDetail,
  SessionRecord,
  TherapistProfile,
} from '../../shared/types';
import {
  acknowledgeReview,
  fetchSessionDetail,
  processSessionMemory,
  submitSupervisorReview,
} from '../lib/api';

interface SessionReviewProps {
  client: ClientProfile;
  therapist: TherapistProfile | null;
  sessionId: string;
  allSessions: SessionRecord[];
  onBackToClient: () => void;
  onSelectSession: (sessionId: string) => void;
  onStartNextSession: () => void;
  onOpenPerceptionLab?: (initialMessage?: string) => void;
}

export function SessionReview({
  client,
  therapist,
  sessionId,
  allSessions,
  onBackToClient,
  onSelectSession,
  onStartNextSession,
  onOpenPerceptionLab,
}: SessionReviewProps) {
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Supervisor review form state
  const [overallFeedback, setOverallFeedback] = useState('');
  const [strengthsNotes, setStrengthsNotes] = useState('');
  const [improvementNotes, setImprovementNotes] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');
  const [recommendedScenario, setRecommendedScenario] = useState('');
  const [followUpAction, setFollowUpAction] = useState('');
  const [highlightedExcerpts, setHighlightedExcerpts] = useState<
    Array<{ turnIndex: number; quote: string; note: string }>
  >([]);
  const [savingReview, setSavingReview] = useState(false);
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);
  const [acknowledging, setAcknowledging] = useState(false);

  const isSupervisorViewer = therapist?.role === 'supervisor' || therapist?.role === 'admin';

  async function loadDetail() {
    try {
      const res = await fetchSessionDetail(sessionId);
      setDetail(res.session);
      if (res.session.supervisorReview) {
        const sr = res.session.supervisorReview;
        setOverallFeedback(sr.overallFeedback || '');
        setStrengthsNotes(sr.strengthsNotes || '');
        setImprovementNotes(sr.improvementNotes || '');
        setPrivateNotes(sr.privateNotes || '');
        setRecommendedScenario(sr.recommendedScenario || '');
        setFollowUpAction(sr.followUpAction || '');
        setHighlightedExcerpts(sr.highlightedExcerpts || []);
      }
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

  async function handleSaveSupervisorReview(status: 'in_progress' | 'completed') {
    if (!overallFeedback.trim()) return;
    setSavingReview(true);
    setReviewMsg(null);
    try {
      await submitSupervisorReview(sessionId, {
        status,
        overallFeedback,
        strengthsNotes,
        improvementNotes,
        privateNotes,
        recommendedScenario,
        followUpAction,
        highlightedExcerpts,
      });
      await loadDetail();
      setReviewMsg(
        status === 'completed'
          ? 'Review completed and therapist notified.'
          : 'Draft feedback saved.'
      );
    } catch (err) {
      setReviewMsg(err instanceof Error ? err.message : 'Failed to save review.');
    } finally {
      setSavingReview(false);
    }
  }

  async function handleAcknowledge() {
    if (!detail?.supervisorReview) return;
    setAcknowledging(true);
    try {
      await acknowledgeReview(detail.supervisorReview.id);
      await loadDetail();
    } finally {
      setAcknowledging(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-12 text-sm text-[#5A4F48]">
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
          className="mb-6 inline-flex items-center gap-1.5 text-sm font-bold text-[#5A4F48]"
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
    <div className="min-h-screen bg-[#FAF7F4] text-[#171614]">
      <header className="border-b border-[#DDD5CC] bg-[#F2EDE7] px-4 py-2.5 sm:px-6 sm:py-0">
        <div className="mx-auto flex min-h-12 max-w-6xl flex-wrap items-center justify-between gap-2.5 sm:h-16 sm:flex-nowrap sm:gap-4">
          <button
            type="button"
            onClick={onBackToClient}
            className="inline-flex items-center gap-1.5 py-1 text-xs font-bold text-[#5A4F48] transition-colors hover:text-[#9A3B1B] sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            <span>Back</span>
          </button>

          <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto sm:gap-2.5">
            {allSessions.length > 1 && (
              <select
                aria-label="Switch session"
                value={sessionId}
                onChange={(e) => onSelectSession(e.target.value)}
                className="max-w-[155px] flex-1 rounded-full border border-[#DDD5CC] bg-white px-3 py-1.5 text-xs font-bold text-[#171614] sm:max-w-none sm:flex-none sm:px-3.5"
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
              className="inline-flex items-center gap-1.5 rounded-full border border-[#8B7E76] bg-white px-3.5 py-1.5 text-xs font-bold text-[#171614] transition-colors hover:border-[#9A3B1B] hover:text-[#9A3B1B] sm:px-4"
            >
              <Download className="h-3.5 w-3.5" />
              Export PDF
            </button>
            {!isSupervisorViewer && (
              <button
                type="button"
                onClick={onStartNextSession}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#9A3B1B] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#7E2E13] sm:px-4"
              >
                <Play className="h-3.5 w-3.5" />
                Next Session
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <header className="mb-6 border-b border-[#DDD5CC] pb-5 sm:mb-8 sm:pb-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-editorial text-xs uppercase tracking-widest text-[#9A3B1B]">
              Session Review · {detail.modality}
            </span>
            {detail.terminatedReason === 'time_limit' && (
              <span className="rounded-full bg-[#F9E5DD] px-2.5 py-0.5 font-mono-editorial text-[10px] font-bold text-[#9A3B1B]">
                AUTO-TERMINATED AT 60-MIN LIMIT
              </span>
            )}
          </div>
          <h1 className="mt-1 font-serif-editorial text-2xl text-[#171614] sm:text-4xl">
            {client.name} — Session {String(detail.sessionNumber).padStart(2, '0')}
          </h1>
          <div className="font-mono-editorial mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#5A4F48] sm:mt-3 sm:text-xs">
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
            <span>LIFECYCLE: {detail.lifecycleStatus.replace(/_/g, ' ').toUpperCase()}</span>
          </div>
        </header>

        {/* Human Supervisor Feedback Section (Distinct from AI Evaluation) */}
        {(detail.supervisorReview || isSupervisorViewer) && (
          <section className="mb-6 rounded-lg border-2 border-[#1D5C63]/40 bg-white p-5 sm:mb-8 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDD5CC] pb-3">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-[#1D5C63]" />
                <div>
                  <p className="font-mono-editorial text-[10px] uppercase tracking-widest text-[#1D5C63]">
                    Human Clinical Supervision
                  </p>
                  <h2 className="font-serif-editorial text-xl text-[#171614]">
                    Supervisor Assessment & Feedback
                  </h2>
                </div>
              </div>
              {detail.supervisorReview && (
                <span className="rounded-full bg-[#E2F0F1] px-2.5 py-0.5 font-mono-editorial text-[10px] font-bold uppercase text-[#1D5C63]">
                  {detail.supervisorReview.status === 'completed' ? 'Review Complete' : 'In Progress'}
                </span>
              )}
            </div>

            {isSupervisorViewer ? (
              <div className="mt-4 space-y-4 text-xs">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block font-bold text-[#171614]">
                      Overall Feedback (Visible to Therapist) *
                    </label>
                    <textarea
                      rows={3}
                      value={overallFeedback}
                      onChange={(e) => setOverallFeedback(e.target.value)}
                      placeholder="Provide grounded, constructive clinical supervision feedback..."
                      className="mt-1 w-full rounded border border-[#DDD5CC] bg-[#FAF7F4] p-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#171614]">
                      Private Supervisor Notes (Hidden from Therapist)
                    </label>
                    <textarea
                      rows={3}
                      value={privateNotes}
                      onChange={(e) => setPrivateNotes(e.target.value)}
                      placeholder="Private cohort or supervision observations..."
                      className="mt-1 w-full rounded border border-[#DDD5CC] bg-[#FAF7F4] p-2.5 text-sm"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block font-bold text-[#171614]">What Was Handled Well</label>
                    <textarea
                      rows={2}
                      value={strengthsNotes}
                      onChange={(e) => setStrengthsNotes(e.target.value)}
                      className="mt-1 w-full rounded border border-[#DDD5CC] bg-[#FAF7F4] p-2.5"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#171614]">
                      What Could Be Handled Differently
                    </label>
                    <textarea
                      rows={2}
                      value={improvementNotes}
                      onChange={(e) => setImprovementNotes(e.target.value)}
                      className="mt-1 w-full rounded border border-[#DDD5CC] bg-[#FAF7F4] p-2.5"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block font-bold text-[#171614]">
                      Recommended Next Scenario
                    </label>
                    <select
                      value={recommendedScenario}
                      onChange={(e) => setRecommendedScenario(e.target.value)}
                      className="mt-1 w-full rounded border border-[#DDD5CC] bg-white px-3 py-2"
                    >
                      <option value="">None selected</option>
                      {CLIENT_LIST.map((cl) => (
                        <option key={cl.id} value={`${cl.name} (${cl.preferredModality})`}>
                          {cl.name} — {cl.preferredModality}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-[#171614]">Follow-Up Action</label>
                    <input
                      value={followUpAction}
                      onChange={(e) => setFollowUpAction(e.target.value)}
                      placeholder="e.g. Practise 10-minute text intake with Tara"
                      className="mt-1 w-full rounded border border-[#DDD5CC] bg-[#FAF7F4] px-3 py-2"
                    />
                  </div>
                </div>

                {highlightedExcerpts.length > 0 && (
                  <div className="rounded border border-[#DDD5CC] bg-[#FAF7F4] p-3">
                    <p className="font-bold text-[#171614]">Highlighted Transcript Excerpts</p>
                    <ul className="mt-2 space-y-1.5">
                      {highlightedExcerpts.map((ex, i) => (
                        <li key={i} className="flex items-start justify-between gap-2">
                          <span>
                            <strong>Turn {ex.turnIndex + 1}:</strong> &ldquo;{ex.quote}&rdquo; —{' '}
                            {ex.note}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setHighlightedExcerpts((prev) => prev.filter((_, idx) => idx !== i))
                            }
                            className="text-[11px] font-bold text-[#BA1A1A]"
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  {reviewMsg && <span className="font-bold text-[#1D5C63]">{reviewMsg}</span>}
                  <div className="ml-auto flex gap-2">
                    <button
                      type="button"
                      disabled={savingReview || !overallFeedback.trim()}
                      onClick={() => void handleSaveSupervisorReview('in_progress')}
                      className="rounded-full border border-[#1D5C63] px-4 py-1.5 font-bold text-[#1D5C63] disabled:opacity-50"
                    >
                      Save Draft
                    </button>
                    <button
                      type="button"
                      disabled={savingReview || !overallFeedback.trim()}
                      onClick={() => void handleSaveSupervisorReview('completed')}
                      className="rounded-full bg-[#1D5C63] px-5 py-1.5 font-bold text-white disabled:opacity-50"
                    >
                      {savingReview ? 'Saving...' : 'Complete Review'}
                    </button>
                  </div>
                </div>
              </div>
            ) : detail.supervisorReview ? (
              <div className="mt-4 space-y-3 text-xs">
                <p className="text-sm leading-relaxed text-[#171614]">
                  {detail.supervisorReview.overallFeedback}
                </p>
                {detail.supervisorReview.strengthsNotes && (
                  <p>
                    <strong className="text-[#1D5C63]">Handled Well: </strong>
                    {detail.supervisorReview.strengthsNotes}
                  </p>
                )}
                {detail.supervisorReview.improvementNotes && (
                  <p>
                    <strong className="text-[#9A3B1B]">Suggestions: </strong>
                    {detail.supervisorReview.improvementNotes}
                  </p>
                )}
                {detail.supervisorReview.recommendedScenario && (
                  <p>
                    <strong>Recommended Next Practice: </strong>
                    {detail.supervisorReview.recommendedScenario}
                  </p>
                )}
                {detail.supervisorReview.followUpAction && (
                  <p>
                    <strong>Follow-Up Action: </strong>
                    {detail.supervisorReview.followUpAction}
                  </p>
                )}

                <div className="flex items-center justify-between border-t border-[#DDD5CC] pt-3">
                  <span className="text-[11px] text-[#5A4F48]">
                    Reviewed by {detail.supervisorReview.supervisorName || 'Supervisor'}
                  </span>
                  {detail.supervisorReview.acknowledgedAt ? (
                    <span className="inline-flex items-center gap-1 font-bold text-[#1D5C63]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Acknowledged on{' '}
                      {new Date(detail.supervisorReview.acknowledgedAt).toLocaleDateString()}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={acknowledging}
                      onClick={() => void handleAcknowledge()}
                      className="rounded-full bg-[#1D5C63] px-4 py-1.5 font-bold text-white"
                    >
                      {acknowledging ? 'Confirming...' : 'Acknowledge Feedback'}
                    </button>
                  )}
                </div>
              </div>
            ) : null}
          </section>
        )}

        {/* 12-Competency AI Evaluation (Clearly separated from human supervision) */}
        {detail.aiEvaluation && (
          <section className="mb-6 rounded-lg border border-[#DDD5CC] bg-white p-5 sm:mb-8 sm:p-7">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#DDD5CC] pb-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#9A3B1B]" />
                <div>
                  <p className="font-mono-editorial text-[10px] uppercase tracking-widest text-[#9A3B1B]">
                    AI Training Evaluation · Rubric v{detail.aiEvaluation.rubricVersion}
                  </p>
                  <h2 className="font-serif-editorial text-xl text-[#171614] sm:text-2xl">
                    Competency Analysis ({detail.aiEvaluation.overallScore}/100)
                  </h2>
                </div>
              </div>
              <span className="font-mono-editorial text-[10px] text-[#5A4F48]">
                AUTOMATED FORMATIVE FEEDBACK · NOT CLINICAL CERTIFICATION
              </span>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[#171614]">
              {detail.aiEvaluation.summaryText}
            </p>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {detail.aiEvaluation.competencyScores.map((c) => (
                <div key={c.key} className="rounded border border-[#DDD5CC] bg-[#FAF7F4] p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#171614]">{c.name}</span>
                    <span className="font-mono-editorial rounded bg-[#F9E5DD] px-1.5 py-0.5 font-bold text-[#9A3B1B]">
                      {c.score}
                    </span>
                  </div>
                  <p className="mt-1.5 italic text-[#5A4F48]">&ldquo;{c.evidenceQuote}&rdquo;</p>
                  <p className="mt-1 text-[11px] text-[#1D5C63]">{c.rationale}</p>
                </div>
              ))}
            </div>

            <div className="mt-5 grid gap-4 border-t border-[#DDD5CC] pt-4 text-xs sm:grid-cols-3">
              <div>
                <h3 className="font-mono-editorial uppercase tracking-wider text-[#1D5C63]">
                  Positive Moments
                </h3>
                <ul className="mt-1.5 space-y-1 text-[#171614]">
                  {detail.aiEvaluation.positiveMoments.map((m, i) => (
                    <li key={i}>• {m}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-mono-editorial uppercase tracking-wider text-[#9A3B1B]">
                  Missed Opportunities
                </h3>
                <ul className="mt-1.5 space-y-1 text-[#171614]">
                  {detail.aiEvaluation.missedOpportunities.map((m, i) => (
                    <li key={i}>• {m}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-mono-editorial uppercase tracking-wider text-[#5A4F48]">
                  Uncertainty & Scope Note
                </h3>
                <p className="mt-1.5 text-[#5A4F48]">{detail.aiEvaluation.uncertaintyNotes}</p>
              </div>
            </div>
          </section>
        )}

        {/* Legacy Scorecard fallback if aiEvaluation not yet generated */}
        {!detail.aiEvaluation && detail.scorecard && (
          <section className="mb-6 rounded-md border border-[#DDD5CC] bg-white p-5 sm:mb-8 sm:p-8">
            <h2 className="font-serif-editorial text-xl text-[#171614]">
              Practice Reflection & Scorecard
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#171614]">
              {detail.scorecard.overallImpression}
            </p>
          </section>
        )}

        <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
          {/* Transcript */}
          <section className="order-2 space-y-3 sm:space-y-4 lg:order-1 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif-editorial text-xl text-[#171614] sm:text-2xl">
                Conversation Transcript
              </h2>
              {onOpenPerceptionLab && (
                <button
                  type="button"
                  onClick={() => {
                    const lastTherapist = [...detail.transcript]
                      .reverse()
                      .find((m) => m.speaker === 'therapist');
                    onOpenPerceptionLab(lastTherapist?.content);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#DDD5CC] bg-white px-3 py-1 text-xs font-bold text-[#1D5C63] hover:border-[#1D5C63]"
                >
                  <MessageSquareText className="h-3.5 w-3.5" />
                  Test Phrasing in Perception Lab
                </button>
              )}
            </div>
            <div className="space-y-4 rounded-md border border-[#DDD5CC] bg-white p-4 sm:p-6">
              {detail.transcript.length === 0 ? (
                <p className="text-sm text-[#5A4F48]">No messages recorded in this session.</p>
              ) : (
                detail.transcript.map((m) => (
                  <div
                    key={m.id}
                    className={`border-b border-[#DDD5CC]/60 pb-4 last:border-b-0 last:pb-0 ${
                      m.speaker === 'client' ? 'border-l-2 border-l-[#9A3B1B] pl-4' : ''
                    }`}
                  >
                    <div className="font-mono-editorial mb-1 flex items-center justify-between text-[11px]">
                      <span
                        className={m.speaker === 'therapist' ? 'text-[#9A3B1B]' : 'text-[#5A4F48]'}
                      >
                        {m.speaker === 'therapist' ? 'THERAPIST' : client.name.toUpperCase()}
                      </span>
                      <div className="flex items-center gap-2">
                        {isSupervisorViewer && (
                          <button
                            type="button"
                            onClick={() => {
                              const note = window.prompt(
                                `Add supervision note for Turn ${m.turnIndex + 1}:`
                              );
                              if (note?.trim()) {
                                setHighlightedExcerpts((prev) => [
                                  ...prev,
                                  {
                                    turnIndex: m.turnIndex,
                                    quote: m.content.slice(0, 120),
                                    note: note.trim(),
                                  },
                                ]);
                              }
                            }}
                            className="text-[10px] font-bold text-[#1D5C63] hover:underline"
                          >
                            + Highlight
                          </button>
                        )}
                        <span className="text-[#8B7E76]">TURN {m.turnIndex + 1}</span>
                      </div>
                    </div>
                    <p className="text-sm leading-relaxed text-[#171614]">{m.content}</p>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Summary & Memory Updates */}
          <aside className="order-1 space-y-5 sm:space-y-6 lg:order-2 lg:col-span-4">
            <div className="rounded-md border border-[#DDD5CC] bg-white p-4 sm:p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-serif-editorial text-xl text-[#171614]">Summary & Memory</h2>
                {detail.memoryStatus === 'completed' && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1D5C63]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Saved
                  </span>
                )}
                {(detail.memoryStatus === 'pending' || detail.memoryStatus === 'processing') && (
                  <span className="inline-flex items-center gap-1 text-xs text-[#5A4F48]">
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
                    <h3 className="font-mono-editorial uppercase tracking-wider text-[#5A4F48]">
                      Summary
                    </h3>
                    <p className="mt-1.5 leading-relaxed text-[#171614]">
                      {detail.summary.summaryText}
                    </p>
                  </div>

                  {detail.summary.topics.length > 0 && (
                    <div>
                      <h3 className="font-mono-editorial uppercase tracking-wider text-[#5A4F48]">
                        Topics Discussed
                      </h3>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {detail.summary.topics.map((t) => (
                          <span
                            key={t}
                            className="rounded-sm border border-[#DDD5CC] bg-[#F2EDE7] px-2 py-0.5 text-[#171614]"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-md border border-[#DDD5CC] bg-white p-4 sm:p-6">
              <h2 className="font-serif-editorial text-xl text-[#171614]">
                Extracted Memories ({detail.extractedMemories.length})
              </h2>
              {detail.extractedMemories.length === 0 ? (
                <p className="mt-2 text-xs text-[#5A4F48]">No structured memories recorded yet.</p>
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {detail.extractedMemories.map((m) => (
                    <li
                      key={m.id}
                      className="rounded border border-[#DDD5CC] bg-[#FAF7F4] p-3 text-xs"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="font-mono-editorial font-medium text-[#9A3B1B]">
                          {m.memoryType.replace(/_/g, ' ')}
                        </span>
                        <span className="rounded-sm border border-[#DDD5CC] bg-white px-1.5 py-0.5 text-[10px] text-[#5A4F48]">
                          {m.confidence}
                        </span>
                      </div>
                      <p className="leading-relaxed text-[#171614]">{m.content}</p>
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
