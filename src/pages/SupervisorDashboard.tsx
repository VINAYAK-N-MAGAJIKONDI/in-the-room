import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ClipboardCheck,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { TherapistPerformanceData } from '../../shared/types';
import {
  fetchSupervisorOverview,
  fetchSupervisorTherapistDetail,
  type SupervisorOverviewResponse,
} from '../lib/api';
import { PerformanceProfile } from './PerformanceProfile';

interface SupervisorDashboardProps {
  section: 'overview' | 'therapists' | 'reviews';
  onOpenSessionReview: (clientId: string, sessionId: string) => void;
}

export function SupervisorDashboard({
  section,
  onOpenSessionReview,
}: SupervisorDashboardProps) {
  const [overview, setOverview] = useState<SupervisorOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTherapist, setSelectedTherapist] = useState<{
    performance: TherapistPerformanceData;
    sessions: Awaited<ReturnType<typeof fetchSupervisorTherapistDetail>>['sessions'];
  } | null>(null);

  useEffect(() => {
    setLoading(true);
    void fetchSupervisorOverview()
      .then((res) => setOverview(res))
      .finally(() => setLoading(false));
  }, [section]);

  async function openTherapist(therapistId: string) {
    setLoading(true);
    try {
      const res = await fetchSupervisorTherapistDetail(therapistId);
      setSelectedTherapist(res);
    } finally {
      setLoading(false);
    }
  }

  if (selectedTherapist) {
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setSelectedTherapist(null)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#5A4F48] hover:text-[#9A3B1B]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to My Therapists
        </button>

        <PerformanceProfile
          preloadedData={selectedTherapist.performance}
          onOpenSession={(cid, sid) => onOpenSessionReview(cid, sid)}
        />

        <section className="rounded-lg border border-[#DDD5CC] bg-white p-5">
          <h2 className="font-serif-editorial text-xl text-[#171614]">
            All Sessions ({selectedTherapist.sessions.length})
          </h2>
          <div className="mt-3 divide-y divide-[#DDD5CC]">
            {selectedTherapist.sessions.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div>
                  <p className="font-bold text-[#171614]">
                    {s.clientName} · Session {String(s.sessionNumber).padStart(2, '0')} ({s.modality})
                  </p>
                  <p className="text-[11px] text-[#5A4F48]">
                    {new Date(s.startedAt).toLocaleString()} · Review:{' '}
                    {s.supervisorReviewStatus.replace(/_/g, ' ')}
                    {s.acknowledgedAt ? ' · Acknowledged' : ''}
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
                    onClick={() => onOpenSessionReview(s.clientId, s.id)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#9A3B1B] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#7E2E13]"
                  >
                    Review Session
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  if (loading || !overview) {
    return (
      <div className="space-y-4">
        <div className="h-28 animate-pulse rounded-lg border border-[#DDD5CC] bg-white" />
        <div className="h-64 animate-pulse rounded-lg border border-[#DDD5CC] bg-white" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="border-b border-[#DDD5CC] pb-5">
        <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#9A3B1B]">
          Clinical Supervision
        </p>
        <h1 className="mt-1 font-serif-editorial text-2xl text-[#171614] sm:text-3xl">
          {section === 'therapists'
            ? 'My Assigned Therapists'
            : section === 'reviews'
              ? 'Sessions Awaiting Review'
              : 'Supervisor Cohort Overview'}
        </h1>
      </header>

      {/* Metrics */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-lg border border-[#DDD5CC] bg-white p-4">
          <div className="flex items-center justify-between text-[11px] text-[#5A4F48]">
            <span>Assigned Therapists</span>
            <Users className="h-4 w-4 text-[#9A3B1B]" />
          </div>
          <p className="mt-2 font-serif-editorial text-3xl text-[#171614]">
            {overview.metrics.assignedTherapists}
          </p>
        </div>
        <div className="rounded-lg border border-[#DDD5CC] bg-white p-4">
          <span className="text-[11px] text-[#5A4F48]">Team Sessions</span>
          <p className="mt-2 font-serif-editorial text-3xl text-[#171614]">
            {overview.metrics.teamCompletedSessions}
          </p>
        </div>
        <div className="rounded-lg border border-[#DDD5CC] bg-white p-4">
          <div className="flex items-center justify-between text-[11px] text-[#5A4F48]">
            <span>Awaiting Review</span>
            <ClipboardCheck className="h-4 w-4 text-[#9A3B1B]" />
          </div>
          <p className="mt-2 font-serif-editorial text-3xl text-[#9A3B1B]">
            {overview.metrics.awaitingReview}
          </p>
        </div>
        <div className="rounded-lg border border-[#DDD5CC] bg-white p-4">
          <div className="flex items-center justify-between text-[11px] text-[#5A4F48]">
            <span>Improving</span>
            <TrendingUp className="h-4 w-4 text-[#1D5C63]" />
          </div>
          <p className="mt-2 font-serif-editorial text-3xl text-[#1D5C63]">
            {overview.metrics.improvingCount}
          </p>
        </div>
        <div className="rounded-lg border border-[#DDD5CC] bg-white p-4">
          <div className="flex items-center justify-between text-[11px] text-[#5A4F48]">
            <span>Declining</span>
            <TrendingDown className="h-4 w-4 text-[#BA1A1A]" />
          </div>
          <p className="mt-2 font-serif-editorial text-3xl text-[#BA1A1A]">
            {overview.metrics.decliningCount}
          </p>
        </div>
      </section>

      {/* Assigned Therapists Grid */}
      {(section === 'overview' || section === 'therapists') && (
        <section className="space-y-3">
          <h2 className="font-serif-editorial text-xl text-[#171614]">My Therapists</h2>
          {overview.therapists.length === 0 ? (
            <div className="rounded-lg border border-[#DDD5CC] bg-white p-6 text-xs text-[#5A4F48]">
              No therapists are currently assigned to you. Ask your Platform Administrator to
              assign trainees to your cohort.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {overview.therapists.map((item) => (
                <article
                  key={item.therapist.id}
                  className="rounded-lg border border-[#DDD5CC] bg-white p-5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-serif-editorial text-xl text-[#171614]">
                        {item.therapist.name}
                      </h3>
                      <p className="text-xs text-[#5A4F48]">
                        {item.therapist.trainingLevel || 'Trainee'} ·{' '}
                        {item.therapist.email || 'No email'}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="font-serif-editorial text-2xl text-[#171614]">
                        {item.overallScore !== null ? `${item.overallScore}` : '—'}
                      </span>
                      <span className="block font-mono-editorial text-[10px] text-[#5A4F48]">
                        {item.isProvisional ? 'PROVISIONAL' : 'ESTABLISHED'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
                    <span className="rounded bg-[#FAF7F4] px-2 py-0.5 font-mono-editorial text-[#5A4F48]">
                      {item.totalSessions} total ({item.voiceSessions} voice / {item.textSessions}{' '}
                      text)
                    </span>
                    {item.needsAttention && (
                      <span className="inline-flex items-center gap-1 rounded bg-[#FFDAD6]/60 px-2 py-0.5 font-bold text-[#93000A]">
                        <AlertTriangle className="h-3 w-3" />
                        Needs attention
                      </span>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[#DDD5CC] pt-3">
                    <span className="text-[11px] text-[#5A4F48]">
                      {item.weakest[0]
                        ? `Growth area: ${item.weakest[0].name}`
                        : 'Awaiting first evaluated session'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void openTherapist(item.therapist.id)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#9A3B1B] hover:underline"
                    >
                      View Profile
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Pending / Recent Sessions for Review */}
      {(section === 'overview' || section === 'reviews') && (
        <section className="rounded-lg border border-[#DDD5CC] bg-white p-5">
          <h2 className="font-serif-editorial text-xl text-[#171614]">
            {section === 'reviews' ? 'Sessions Awaiting Feedback' : 'Recent Cohort Sessions'}
          </h2>
          {(section === 'reviews' ? overview.pendingFeedbackSessions : overview.recentSessions)
            .length === 0 ? (
            <p className="mt-3 text-xs text-[#5A4F48]">No sessions in this queue.</p>
          ) : (
            <div className="mt-3 divide-y divide-[#DDD5CC]">
              {(section === 'reviews'
                ? overview.pendingFeedbackSessions
                : overview.recentSessions
              ).map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#171614]">
                      {s.therapistName} → {s.clientName} (Session{' '}
                      {String(s.sessionNumber).padStart(2, '0')} · {s.modality})
                    </p>
                    <p className="text-[11px] text-[#5A4F48]">
                      {new Date(s.startedAt).toLocaleString()} · Status:{' '}
                      {s.supervisorReviewStatus.replace(/_/g, ' ')}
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
                      onClick={() => onOpenSessionReview(s.clientId, s.id)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#9A3B1B] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#7E2E13]"
                    >
                      Open Review
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
