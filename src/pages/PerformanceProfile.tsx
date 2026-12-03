import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Award,
  Info,
  MessageSquare,
  Mic,
  Minus,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { CLIENT_LIST } from '../../shared/clients';
import type { TherapistPerformanceData } from '../../shared/types';
import { fetchMyPerformance } from '../lib/api';

interface PerformanceProfileProps {
  /** If provided, renders a pre-loaded performance object (e.g. from Supervisor view). */
  preloadedData?: TherapistPerformanceData;
  onOpenSession?: (clientId: string, sessionId: string) => void;
  onSelectClient?: (clientId: string) => void;
}

export function PerformanceProfile({
  preloadedData,
  onOpenSession,
  onSelectClient,
}: PerformanceProfileProps) {
  const [data, setData] = useState<TherapistPerformanceData | null>(preloadedData || null);
  const [loading, setLoading] = useState(!preloadedData);
  const [modality, setModality] = useState<string>('');
  const [clientId, setClientId] = useState<string>('');
  const [days, setDays] = useState<string>('');
  const [expandedComp, setExpandedComp] = useState<string | null>(null);

  useEffect(() => {
    if (preloadedData) {
      setData(preloadedData);
      setLoading(false);
      return;
    }
    setLoading(true);
    void fetchMyPerformance({
      modality: modality || undefined,
      clientId: clientId || undefined,
      days: days ? Number(days) : undefined,
    })
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, [preloadedData, modality, clientId, days]);

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-32 animate-pulse rounded-lg border border-[#DDD5CC] bg-white" />
        <div className="h-64 animate-pulse rounded-lg border border-[#DDD5CC] bg-white" />
      </div>
    );
  }

  const { summary } = data;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DDD5CC] pb-5">
        <div>
          <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#9A3B1B]">
            Competency & Progress Profile
          </p>
          <h1 className="mt-1 font-serif-editorial text-2xl text-[#171614] sm:text-3xl">
            {data.therapist.name} — Performance Overview
          </h1>
          <p className="mt-1 text-xs text-[#5A4F48]">
            Formative training analytics across voice and text sessions. Not clinical certification.
          </p>
        </div>

        {!preloadedData && (
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter by modality"
              value={modality}
              onChange={(e) => setModality(e.target.value)}
              className="rounded-md border border-[#DDD5CC] bg-white px-3 py-1.5 text-xs font-bold text-[#171614]"
            >
              <option value="">All Modalities</option>
              <option value="voice">Voice Only</option>
              <option value="text">Text Only</option>
            </select>
            <select
              aria-label="Filter by client"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="rounded-md border border-[#DDD5CC] bg-white px-3 py-1.5 text-xs font-bold text-[#171614]"
            >
              <option value="">All Clients</option>
              {CLIENT_LIST.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by date range"
              value={days}
              onChange={(e) => setDays(e.target.value)}
              className="rounded-md border border-[#DDD5CC] bg-white px-3 py-1.5 text-xs font-bold text-[#171614]"
            >
              <option value="">All Time</option>
              <option value="7">Last 7 Days</option>
              <option value="30">Last 30 Days</option>
            </select>
          </div>
        )}
      </header>

      {/* Top KPI Row */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-[#DDD5CC] bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="font-mono-editorial text-[11px] uppercase tracking-wider text-[#5A4F48]">
              Overall Score
            </span>
            <Award className="h-4 w-4 text-[#9A3B1B]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-serif-editorial text-4xl font-semibold text-[#171614]">
              {summary.evaluatedSessionCount > 0 ? summary.overallScore : '—'}
            </span>
            <span className="text-xs text-[#5A4F48]">/ 100</span>
          </div>
          <div className="mt-2 flex items-center gap-1.5">
            <span
              className={`rounded-full px-2 py-0.5 font-mono-editorial text-[10px] font-bold ${
                summary.isProvisional
                  ? 'bg-[#F9E5DD] text-[#9A3B1B]'
                  : 'bg-[#E2F0F1] text-[#1D5C63]'
              }`}
            >
              {summary.isProvisional ? 'PROVISIONAL' : 'ESTABLISHED'}
            </span>
            <span className="text-[11px] text-[#5A4F48]">
              {summary.evaluatedSessionCount} evaluated
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-[#DDD5CC] bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="font-mono-editorial text-[11px] uppercase tracking-wider text-[#5A4F48]">
              Voice Sessions
            </span>
            <Mic className="h-4 w-4 text-[#9A3B1B]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-serif-editorial text-3xl text-[#171614]">
              {summary.voiceScore !== null ? summary.voiceScore : '—'}
            </span>
            <span className="text-xs text-[#5A4F48]">/ 100</span>
          </div>
          <p className="mt-2 text-[11px] text-[#5A4F48]">
            {data.evaluatedSessions.filter((s) => s.modality === 'voice').length} voice session(s)
          </p>
        </div>

        <div className="rounded-lg border border-[#DDD5CC] bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="font-mono-editorial text-[11px] uppercase tracking-wider text-[#5A4F48]">
              Text Sessions
            </span>
            <MessageSquare className="h-4 w-4 text-[#1D5C63]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-serif-editorial text-3xl text-[#171614]">
              {summary.textScore !== null ? summary.textScore : '—'}
            </span>
            <span className="text-xs text-[#5A4F48]">/ 100</span>
          </div>
          <p className="mt-2 text-[11px] text-[#5A4F48]">
            {data.evaluatedSessions.filter((s) => s.modality === 'text').length} text session(s)
          </p>
        </div>

        <div className="rounded-lg border border-[#DDD5CC] bg-[#F2EDE7]/60 p-5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#171614]">
            <Info className="h-4 w-4 text-[#1D5C63]" />
            Scoring Methodology
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#5A4F48]">
            {summary.methodologyNote}
          </p>
        </div>
      </section>

      {/* Strongest & Weakest */}
      {summary.evaluatedSessionCount > 0 && (
        <section className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-[#DDD5CC] bg-white p-5">
            <h2 className="font-mono-editorial text-xs uppercase tracking-wider text-[#1D5C63]">
              Strongest Competencies
            </h2>
            <ul className="mt-3 space-y-2">
              {summary.strongest.map((c) => (
                <li key={c.key} className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#171614]">{c.name}</span>
                  <span className="font-mono-editorial font-bold text-[#1D5C63]">
                    {c.currentScore}/100
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border border-[#DDD5CC] bg-white p-5">
            <h2 className="font-mono-editorial text-xs uppercase tracking-wider text-[#9A3B1B]">
              Focus Areas to Strengthen
            </h2>
            <ul className="mt-3 space-y-2">
              {summary.weakest.map((c) => (
                <li key={c.key} className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#171614]">{c.name}</span>
                  <span className="font-mono-editorial font-bold text-[#9A3B1B]">
                    {c.currentScore}/100
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* 12-Competency Breakdown */}
      <section className="rounded-lg border border-[#DDD5CC] bg-white p-5 sm:p-6">
        <h2 className="font-serif-editorial text-xl text-[#171614]">
          12-Competency Breakdown
        </h2>
        <p className="mt-1 text-xs text-[#5A4F48]">
          Click any competency to trace the exact session scores and transcript evidence behind it.
        </p>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {summary.competencies.map((comp) => {
            const isExpanded = expandedComp === comp.key;
            return (
              <div
                key={comp.key}
                className="rounded-md border border-[#DDD5CC] bg-[#FAF7F4] p-3.5"
              >
                <button
                  type="button"
                  onClick={() => setExpandedComp(isExpanded ? null : comp.key)}
                  className="w-full text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#171614]">{comp.name}</span>
                    <div className="flex items-center gap-1.5 font-mono-editorial text-xs">
                      {comp.trend === 'improving' && (
                        <ArrowUpRight className="h-3.5 w-3.5 text-[#1D5C63]" />
                      )}
                      {comp.trend === 'declining' && (
                        <ArrowDownRight className="h-3.5 w-3.5 text-[#BA1A1A]" />
                      )}
                      {comp.trend === 'steady' && (
                        <Minus className="h-3.5 w-3.5 text-[#5A4F48]" />
                      )}
                      <span className="font-bold text-[#171614]">
                        {comp.evidenceCount > 0 ? `${comp.currentScore}` : '—'}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#DDD5CC]">
                    <div
                      className="h-full rounded-full bg-[#9A3B1B] transition-all"
                      style={{ width: `${comp.evidenceCount > 0 ? comp.currentScore : 0}%` }}
                    />
                  </div>
                </button>

                {isExpanded && (
                  <div className="mt-3 space-y-2 border-t border-[#DDD5CC] pt-2.5 text-[11px]">
                    {data.evaluatedSessions.length === 0 ? (
                      <p className="text-[#5A4F48]">No session evidence recorded yet.</p>
                    ) : (
                      data.evaluatedSessions.slice(0, 4).map((sess) => {
                        const match = sess.competencyScores.find((c) => c.key === comp.key);
                        if (!match) return null;
                        return (
                          <div key={sess.sessionId} className="rounded bg-white p-2">
                            <div className="flex items-center justify-between font-bold text-[#171614]">
                              <span>
                                {sess.clientName} S{String(sess.sessionNumber).padStart(2, '0')} (
                                {sess.modality})
                              </span>
                              <span>{match.score}/100</span>
                            </div>
                            <p className="mt-0.5 italic text-[#5A4F48]">
                              &ldquo;{match.evidenceQuote}&rdquo;
                            </p>
                            <p className="mt-0.5 text-[#1D5C63]">{match.rationale}</p>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Evaluated Sessions & Supervisor Feedback */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-lg border border-[#DDD5CC] bg-white p-5 lg:col-span-7">
          <h2 className="font-serif-editorial text-xl text-[#171614]">
            Evaluated Session History
          </h2>
          {data.evaluatedSessions.length === 0 ? (
            <p className="mt-3 text-xs text-[#5A4F48]">
              Complete a voice or text session to generate your first 12-competency evaluation.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-[#DDD5CC]">
              {data.evaluatedSessions.map((s) => (
                <div
                  key={s.sessionId}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#171614]">
                      {s.clientName} · Session {String(s.sessionNumber).padStart(2, '0')}{' '}
                      <span className="ml-1 rounded bg-[#F2EDE7] px-1.5 py-0.5 font-mono-editorial text-[10px] uppercase">
                        {s.modality}
                      </span>
                    </p>
                    <p className="text-[11px] text-[#5A4F48]">
                      {new Date(s.startedAt).toLocaleDateString()} · Review:{' '}
                      {s.supervisorReviewStatus.replace(/_/g, ' ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono-editorial font-bold text-[#9A3B1B]">
                      {s.overallScore}/100
                    </span>
                    {onOpenSession && (
                      <button
                        type="button"
                        onClick={() => onOpenSession(s.clientId, s.sessionId)}
                        className="inline-flex items-center gap-1 font-bold text-[#1D5C63] hover:underline"
                      >
                        Inspect
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <aside className="space-y-4 lg:col-span-5">
          <div className="rounded-lg border border-[#DDD5CC] bg-white p-5">
            <h2 className="font-serif-editorial text-xl text-[#171614]">
              Supervisor Feedback
            </h2>
            {data.recentFeedback.length === 0 ? (
              <p className="mt-3 text-xs text-[#5A4F48]">
                No human supervisor feedback recorded yet.
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {data.recentFeedback.slice(0, 5).map((fb) => (
                  <li key={fb.id} className="rounded border border-[#DDD5CC] bg-[#FAF7F4] p-3 text-xs">
                    <div className="flex items-center justify-between text-[10px] text-[#5A4F48]">
                      <span className="font-bold text-[#171614]">
                        {fb.supervisorName || 'Supervisor'}
                      </span>
                      <span>{new Date(fb.createdAt).toLocaleDateString()}</span>
                    </div>
                    <p className="mt-1 leading-relaxed text-[#171614]">{fb.content}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-lg border border-[#DDD5CC] bg-white p-5">
            <h2 className="font-serif-editorial text-lg text-[#171614]">
              Recommended Next Practice
            </h2>
            <div className="mt-3 space-y-2.5">
              {data.recommendedScenarios.map((rec) => (
                <div
                  key={`${rec.clientId}-${rec.recommendedModality}`}
                  className="flex items-center justify-between gap-2 rounded border border-[#DDD5CC] bg-[#FAF7F4] p-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#171614]">
                      {rec.clientName} ({rec.recommendedModality})
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#5A4F48]">{rec.reason}</p>
                  </div>
                  {onSelectClient && (
                    <button
                      type="button"
                      onClick={() => onSelectClient(rec.clientId)}
                      className="shrink-0 rounded-full bg-[#9A3B1B] px-3 py-1 text-[11px] font-bold text-white"
                    >
                      Open
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
