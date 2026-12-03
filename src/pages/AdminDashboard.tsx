import { AlertTriangle, CheckCircle2, Plus, Shield, UserCheck, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  AdminSupervisorRow,
  AdminTherapistRow,
  AuditLogEntry,
  UserRole,
} from '../../shared/types';
import {
  assignSupervisor,
  createAdminUser,
  fetchAdminClients,
  fetchAdminOverview,
  fetchAdminSessions,
  fetchAdminUsers,
  fetchAuditLogs,
  updateAdminClient,
  updateAdminUser,
} from '../lib/api';

interface AdminDashboardProps {
  section: 'overview' | 'supervisors' | 'therapists' | 'clients' | 'sessions' | 'audit';
}

export function AdminDashboard({ section }: AdminDashboardProps) {
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof fetchAdminOverview>> | null>(
    null
  );
  const [therapists, setTherapists] = useState<AdminTherapistRow[]>([]);
  const [supervisors, setSupervisors] = useState<AdminSupervisorRow[]>([]);
  const [clients, setClients] = useState<Awaited<ReturnType<typeof fetchAdminClients>>['clients']>(
    []
  );
  const [sessions, setSessions] = useState<
    Awaited<ReturnType<typeof fetchAdminSessions>>['sessions']
  >([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create user modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newRole, setNewRole] = useState<UserRole>('therapist');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newSupervisorId, setNewSupervisorId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Deactivate confirmation dialog state
  const [confirmDeactivate, setConfirmDeactivate] = useState<{
    id: string;
    name: string;
    nextStatus: 'active' | 'inactive';
  } | null>(null);

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const [ov, users] = await Promise.all([fetchAdminOverview(), fetchAdminUsers()]);
      setOverview(ov);
      setTherapists(users.therapists);
      setSupervisors(users.supervisors);

      if (section === 'clients') {
        const cl = await fetchAdminClients();
        setClients(cl.clients);
      } else if (section === 'sessions') {
        const ss = await fetchAdminSessions();
        setSessions(ss.sessions);
      } else if (section === 'audit') {
        const al = await fetchAuditLogs();
        setAuditLogs(al.logs);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load administrator data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await createAdminUser({
        name: newName,
        email: newEmail,
        password: newPassword || undefined,
        role: newRole,
        supervisorId: newRole === 'therapist' && newSupervisorId ? newSupervisorId : undefined,
      });
      setCreateOpen(false);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewSupervisorId('');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAssign(therapistId: string, supervisorId: string) {
    try {
      await assignSupervisor(therapistId, supervisorId || null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assignment failed.');
    }
  }

  async function handleConfirmStatusChange() {
    if (!confirmDeactivate) return;
    try {
      await updateAdminUser(confirmDeactivate.id, { status: confirmDeactivate.nextStatus });
      setConfirmDeactivate(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  }

  if (loading && !overview) {
    return (
      <div className="space-y-4">
        <div className="h-28 animate-pulse rounded-lg border border-[#DDD5CC] bg-white" />
        <div className="h-64 animate-pulse rounded-lg border border-[#DDD5CC] bg-white" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DDD5CC] pb-5">
        <div>
          <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#9A3B1B]">
            Platform Administration
          </p>
          <h1 className="mt-1 font-serif-editorial text-2xl text-[#171614] sm:text-3xl">
            {section === 'supervisors'
              ? 'Supervisors Management'
              : section === 'therapists'
                ? 'Therapists & Assignments'
                : section === 'clients'
                  ? 'AI Client Profiles'
                  : section === 'sessions'
                    ? 'Platform Sessions'
                    : section === 'audit'
                      ? 'Audit Logs'
                      : 'Administrator Overview'}
          </h1>
        </div>

        {(section === 'overview' || section === 'supervisors' || section === 'therapists') && (
          <button
            type="button"
            onClick={() => {
              setNewRole(section === 'supervisors' ? 'supervisor' : 'therapist');
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#9A3B1B] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#7E2E13]"
          >
            <Plus className="h-4 w-4" />
            Create User
          </button>
        )}
      </header>

      {error && (
        <div className="rounded-lg border border-[#BA1A1A]/40 bg-[#FFDAD6]/40 p-3 text-xs text-[#93000A]">
          {error}
        </div>
      )}

      {/* Overview Metrics */}
      {section === 'overview' && overview && (
        <>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[#DDD5CC] bg-white p-5">
              <div className="flex items-center justify-between text-xs text-[#5A4F48]">
                <span>Therapists / Supervisors</span>
                <Users className="h-4 w-4 text-[#9A3B1B]" />
              </div>
              <p className="mt-2 font-serif-editorial text-3xl text-[#171614]">
                {overview.metrics.totalTherapists}{' '}
                <span className="text-base text-[#5A4F48]">
                  / {overview.metrics.totalSupervisors}
                </span>
              </p>
              <p className="mt-1 text-[11px] text-[#5A4F48]">
                {overview.metrics.activeUsers} active accounts
              </p>
            </div>

            <div className="rounded-lg border border-[#DDD5CC] bg-white p-5">
              <span className="text-xs text-[#5A4F48]">Total Sessions</span>
              <p className="mt-2 font-serif-editorial text-3xl text-[#171614]">
                {overview.metrics.totalSessions}
              </p>
              <p className="mt-1 text-[11px] text-[#5A4F48]">
                {overview.metrics.completedSessions} completed
              </p>
            </div>

            <div className="rounded-lg border border-[#DDD5CC] bg-white p-5">
              <span className="text-xs text-[#5A4F48]">Voice vs. Text</span>
              <p className="mt-2 font-serif-editorial text-3xl text-[#171614]">
                {overview.metrics.voiceSessions}{' '}
                <span className="text-base text-[#5A4F48]">/ {overview.metrics.textSessions}</span>
              </p>
              <p className="mt-1 text-[11px] text-[#5A4F48]">Voice / Text modality split</p>
            </div>

            <div className="rounded-lg border border-[#DDD5CC] bg-white p-5">
              <span className="text-xs text-[#5A4F48]">Avg Duration</span>
              <p className="mt-2 font-serif-editorial text-3xl text-[#171614]">
                {Math.floor(overview.metrics.avgDurationSeconds / 60)}m{' '}
                {overview.metrics.avgDurationSeconds % 60}s
              </p>
              <p className="mt-1 text-[11px] text-[#5A4F48]">Across completed sessions</p>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-12">
            <section className="rounded-lg border border-[#DDD5CC] bg-white p-5 lg:col-span-6">
              <h2 className="font-serif-editorial text-xl text-[#171614]">
                Therapists Requiring Attention
              </h2>
              {overview.therapistsRequiringAttention.length === 0 ? (
                <p className="mt-3 text-xs text-[#5A4F48]">All active therapists are on track.</p>
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {overview.therapistsRequiringAttention.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center justify-between gap-2 rounded border border-[#DDD5CC] bg-[#FAF7F4] p-3 text-xs"
                    >
                      <div>
                        <p className="font-bold text-[#171614]">{t.name}</p>
                        <p className="text-[11px] text-[#5A4F48]">{t.email}</p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded bg-[#FFDAD6]/60 px-2 py-0.5 text-[11px] font-bold text-[#93000A]">
                        <AlertTriangle className="h-3 w-3" />
                        {t.reason}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-lg border border-[#DDD5CC] bg-white p-5 lg:col-span-6">
              <h2 className="font-serif-editorial text-xl text-[#171614]">Recent Activity</h2>
              {overview.recentActivity.length === 0 ? (
                <p className="mt-3 text-xs text-[#5A4F48]">No sessions recorded yet.</p>
              ) : (
                <ul className="mt-3 divide-y divide-[#DDD5CC]">
                  {overview.recentActivity.slice(0, 8).map((act) => (
                    <li key={act.id} className="flex items-center justify-between py-2.5 text-xs">
                      <div>
                        <p className="font-bold text-[#171614]">
                          {act.therapistName} · {act.clientId} S
                          {String(act.sessionNumber).padStart(2, '0')}
                        </p>
                        <p className="text-[11px] text-[#5A4F48]">
                          {act.modality} · {new Date(act.startedAt).toLocaleString()}
                        </p>
                      </div>
                      <span className="rounded bg-[#F2EDE7] px-2 py-0.5 font-mono-editorial text-[10px] uppercase">
                        {act.lifecycleStatus}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}

      {/* Therapists Table */}
      {(section === 'overview' || section === 'therapists') && (
        <section className="overflow-hidden rounded-lg border border-[#DDD5CC] bg-white">
          <div className="border-b border-[#DDD5CC] px-5 py-4">
            <h2 className="font-serif-editorial text-xl text-[#171614]">
              Therapists ({therapists.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF7F4] font-mono-editorial text-[10px] uppercase tracking-wider text-[#5A4F48]">
                <tr>
                  <th className="px-4 py-3">Therapist</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Assigned Supervisor</th>
                  <th className="px-4 py-3">Sessions</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDD5CC]">
                {therapists.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-3">
                      <p className="font-bold text-[#171614]">{t.name}</p>
                      <p className="text-[11px] text-[#5A4F48]">{t.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono-editorial text-[10px] font-bold uppercase ${
                          t.status === 'active'
                            ? 'bg-[#E2F0F1] text-[#1D5C63]'
                            : 'bg-[#FFDAD6] text-[#93000A]'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Assign supervisor for ${t.name}`}
                        value={t.assignedSupervisorId || ''}
                        onChange={(e) => void handleAssign(t.id, e.target.value)}
                        className="rounded border border-[#DDD5CC] bg-white px-2 py-1 text-xs text-[#171614]"
                      >
                        <option value="">Unassigned</option>
                        {supervisors.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 font-mono-editorial">{t.completedSessions}</td>
                    <td className="px-4 py-3 font-mono-editorial font-bold text-[#9A3B1B]">
                      {t.overallScore !== null ? `${t.overallScore}/100` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeactivate({
                            id: t.id,
                            name: t.name,
                            nextStatus: t.status === 'active' ? 'inactive' : 'active',
                          })
                        }
                        className="font-bold text-[#5A4F48] hover:text-[#BA1A1A]"
                      >
                        {t.status === 'active' ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Supervisors Table */}
      {(section === 'overview' || section === 'supervisors') && (
        <section className="overflow-hidden rounded-lg border border-[#DDD5CC] bg-white">
          <div className="border-b border-[#DDD5CC] px-5 py-4">
            <h2 className="font-serif-editorial text-xl text-[#171614]">
              Clinical Supervisors ({supervisors.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF7F4] font-mono-editorial text-[10px] uppercase tracking-wider text-[#5A4F48]">
                <tr>
                  <th className="px-4 py-3">Supervisor</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Assigned Therapists</th>
                  <th className="px-4 py-3">Reviewed</th>
                  <th className="px-4 py-3">Pending Reviews</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDD5CC]">
                {supervisors.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3">
                      <p className="font-bold text-[#171614]">{s.name}</p>
                      <p className="text-[11px] text-[#5A4F48]">{s.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono-editorial text-[10px] font-bold uppercase ${
                          s.status === 'active'
                            ? 'bg-[#E2F0F1] text-[#1D5C63]'
                            : 'bg-[#FFDAD6] text-[#93000A]'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono-editorial">{s.assignedTherapistCount}</td>
                    <td className="px-4 py-3 font-mono-editorial">{s.reviewedSessionsCount}</td>
                    <td className="px-4 py-3 font-mono-editorial text-[#9A3B1B]">
                      {s.pendingReviewsCount}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeactivate({
                            id: s.id,
                            name: s.name,
                            nextStatus: s.status === 'active' ? 'inactive' : 'active',
                          })
                        }
                        className="font-bold text-[#5A4F48] hover:text-[#BA1A1A]"
                      >
                        {s.status === 'active' ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* AI Clients Management */}
      {section === 'clients' && (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {clients.map((cl) => (
            <div key={cl.id} className="rounded-lg border border-[#DDD5CC] bg-white p-5 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-serif-editorial text-lg text-[#171614]">{cl.name}</h3>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono-editorial text-[10px] font-bold ${
                    cl.isActive ? 'bg-[#E2F0F1] text-[#1D5C63]' : 'bg-[#FFDAD6] text-[#93000A]'
                  }`}
                >
                  {cl.isActive ? 'ACTIVE' : 'DISABLED'}
                </span>
              </div>
              <p className="mt-1 text-[#5A4F48]">
                {cl.age} · {cl.location} · {cl.occupation}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#DDD5CC] pt-3">
                <span className="font-mono-editorial text-[10px] uppercase text-[#5A4F48]">
                  {cl.preferredModality} · {cl.difficultyLevel}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void updateAdminClient(cl.id, { isActive: !cl.isActive }).then(() => refresh())
                  }
                  className="font-bold text-[#9A3B1B] hover:underline"
                >
                  {cl.isActive ? 'Disable' : 'Enable'}
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Platform Sessions */}
      {section === 'sessions' && (
        <section className="overflow-hidden rounded-lg border border-[#DDD5CC] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF7F4] font-mono-editorial text-[10px] uppercase text-[#5A4F48]">
                <tr>
                  <th className="px-4 py-3">Therapist</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Modality</th>
                  <th className="px-4 py-3">Lifecycle</th>
                  <th className="px-4 py-3">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDD5CC]">
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-bold text-[#171614]">{s.therapistName}</td>
                    <td className="px-4 py-3">
                      {s.clientId} · S{String(s.sessionNumber).padStart(2, '0')}
                    </td>
                    <td className="px-4 py-3 font-mono-editorial uppercase">{s.modality}</td>
                    <td className="px-4 py-3 font-mono-editorial">{s.lifecycleStatus}</td>
                    <td className="px-4 py-3 font-mono-editorial font-bold text-[#9A3B1B]">
                      {s.overallScore !== null ? `${s.overallScore}/100` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Audit Logs */}
      {section === 'audit' && (
        <section className="rounded-lg border border-[#DDD5CC] bg-white p-5">
          <div className="mb-3 flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#9A3B1B]" />
            <h2 className="font-serif-editorial text-xl text-[#171614]">Audit Trail</h2>
          </div>
          <div className="divide-y divide-[#DDD5CC] text-xs">
            {auditLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <span className="font-mono-editorial font-bold text-[#9A3B1B]">{log.action}</span>{' '}
                  <span className="text-[#171614]">
                    by {log.actorName || log.actorId} ({log.actorRole})
                  </span>
                  <p className="text-[11px] text-[#5A4F48]">
                    Target: {log.targetType} / {log.targetId}
                  </p>
                </div>
                <span className="font-mono-editorial text-[10px] text-[#5A4F48]">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Create User Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#171614]/60 p-4">
          <form
            onSubmit={handleCreateUser}
            className="w-full max-w-md rounded-lg border border-[#DDD5CC] bg-white p-6 shadow-xl"
          >
            <h2 className="font-serif-editorial text-xl text-[#171614]">
              Create Platform Account
            </h2>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#171614]">Role</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="mt-1 w-full rounded border border-[#DDD5CC] px-3 py-2"
                >
                  <option value="therapist">Therapist</option>
                  <option value="supervisor">Clinical Supervisor</option>
                  <option value="admin">Platform Administrator</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-[#171614]">Full Name</label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Dr. Ananya Rao"
                  className="mt-1 w-full rounded border border-[#DDD5CC] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-[#171614]">Email</label>
                <input
                  required
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="ananya@university.edu"
                  className="mt-1 w-full rounded border border-[#DDD5CC] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-[#171614]">Temporary Password</label>
                <input
                  required
                  minLength={6}
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="mt-1 w-full rounded border border-[#DDD5CC] px-3 py-2"
                />
              </div>
              {newRole === 'therapist' && supervisors.length > 0 && (
                <div>
                  <label className="block font-bold text-[#171614]">
                    Assign Supervisor (optional)
                  </label>
                  <select
                    value={newSupervisorId}
                    onChange={(e) => setNewSupervisorId(e.target.value)}
                    className="mt-1 w-full rounded border border-[#DDD5CC] px-3 py-2"
                  >
                    <option value="">Unassigned</option>
                    {supervisors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-full border border-[#DDD5CC] px-4 py-1.5 text-xs font-bold text-[#5A4F48]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#9A3B1B] px-5 py-1.5 text-xs font-bold text-white"
              >
                <UserCheck className="h-3.5 w-3.5" />
                {submitting ? 'Creating...' : 'Create Account'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Destructive Action Confirmation Dialog */}
      {confirmDeactivate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#171614]/60 p-4">
          <div className="w-full max-w-sm rounded-lg border border-[#DDD5CC] bg-white p-6 shadow-xl">
            <h2 className="font-serif-editorial text-lg text-[#171614]">
              {confirmDeactivate.nextStatus === 'inactive'
                ? 'Deactivate Account?'
                : 'Reactivate Account?'}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#5A4F48]">
              Are you sure you want to set <strong>{confirmDeactivate.name}</strong> to{' '}
              <strong>{confirmDeactivate.nextStatus}</strong>?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeactivate(null)}
                className="rounded-full border border-[#DDD5CC] px-4 py-1.5 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmStatusChange()}
                className="inline-flex items-center gap-1 rounded-full bg-[#BA1A1A] px-4 py-1.5 text-xs font-bold text-white"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
