import {
  Activity,
  Award,
  Bell,
  BookOpen,
  ClipboardCheck,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Settings,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { BRAND } from '../../shared/brand';
import type { AppNotification, TherapistProfile } from '../../shared/types';
import { fetchNotifications, markNotificationsRead } from '../lib/api';

export type NavTab =
  | 'overview'
  | 'practice'
  | 'clients'
  | 'sessions'
  | 'performance'
  | 'perception'
  | 'resources'
  | 'sup-overview'
  | 'sup-therapists'
  | 'sup-reviews'
  | 'admin-overview'
  | 'admin-supervisors'
  | 'admin-therapists'
  | 'admin-clients'
  | 'admin-sessions'
  | 'admin-audit'
  | 'settings';

interface NavItem {
  id: NavTab;
  label: string;
  icon: typeof LayoutDashboard;
}

function getNavItems(role: TherapistProfile['role']): NavItem[] {
  if (role === 'admin') {
    return [
      { id: 'admin-overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'admin-supervisors', label: 'Supervisors', icon: Users },
      { id: 'admin-therapists', label: 'Therapists', icon: Users },
      { id: 'admin-clients', label: 'AI Clients', icon: MessageSquareText },
      { id: 'admin-sessions', label: 'Sessions', icon: FileText },
      { id: 'admin-audit', label: 'Audit Logs', icon: Shield },
      { id: 'settings', label: 'Settings', icon: Settings },
    ];
  }
  if (role === 'supervisor') {
    return [
      { id: 'sup-overview', label: 'Supervision Overview', icon: LayoutDashboard },
      { id: 'sup-therapists', label: 'My Therapists', icon: Users },
      { id: 'sup-reviews', label: 'Session Reviews', icon: ClipboardCheck },
      { id: 'clients', label: 'My Practice Clients', icon: MessageSquareText },
      { id: 'sessions', label: 'My Sessions', icon: FileText },
      { id: 'performance', label: 'My Performance', icon: Award },
      { id: 'perception', label: 'Perception Lab', icon: Activity },
      { id: 'settings', label: 'Settings', icon: Settings },
    ];
  }
  return [
    { id: 'overview', label: 'My Dashboard', icon: LayoutDashboard },
    { id: 'clients', label: 'AI Clients', icon: MessageSquareText },
    { id: 'sessions', label: 'My Sessions', icon: FileText },
    { id: 'performance', label: 'Performance', icon: Award },
    { id: 'perception', label: 'Perception Lab', icon: Activity },
    { id: 'resources', label: 'Learning Resources', icon: BookOpen },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];
}

interface AppShellProps {
  user: TherapistProfile;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onSignOut: () => void;
  onNavigateLink?: (linkView: string | null, linkId: string | null) => void;
  children: ReactNode;
}

export function AppShell({
  user,
  activeTab,
  onSelectTab,
  onSignOut,
  onNavigateLink,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const navItems = getNavItems(user.role);

  async function loadNotifications() {
    try {
      const res = await fetchNotifications();
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // ignore transient polling failure
    }
  }

  useEffect(() => {
    void loadNotifications();
    const timer = window.setInterval(() => {
      void loadNotifications();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [user.id]);

  const roleBadge =
    user.role === 'admin'
      ? 'Platform Admin'
      : user.role === 'supervisor'
        ? 'Clinical Supervisor'
        : 'Therapist';

  return (
    <div className="flex min-h-screen bg-[#FAF7F4] text-[#171614]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#DDD5CC] bg-[#F2EDE7]/70 lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-[#DDD5CC] px-5">
          <span
            className="flex h-7 w-7 items-center justify-center rounded-md bg-[#9A3B1B] font-serif-editorial text-sm font-bold text-white"
            aria-hidden="true"
          >
            C
          </span>
          <div className="min-w-0">
            <p className="font-serif-editorial truncate text-base font-semibold text-[#171614]">
              {BRAND.name}
            </p>
            <p className="font-mono-editorial text-[10px] uppercase tracking-wider text-[#5A4F48]">
              {roleBadge}
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-bold transition-colors ${
                  active
                    ? 'bg-[#171614] text-[#FAF7F4]'
                    : 'text-[#5A4F48] hover:bg-white hover:text-[#171614]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#DDD5CC] p-4">
          <p className="truncate text-xs font-bold text-[#171614]">{user.name}</p>
          <p className="truncate text-[11px] text-[#5A4F48]">{user.email || 'Practice account'}</p>
          <button
            type="button"
            onClick={onSignOut}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[#DDD5CC] bg-white px-3 py-1.5 text-xs font-bold text-[#171614] transition-colors hover:border-[#9A3B1B] hover:text-[#9A3B1B]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#171614]/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-[#FAF7F4] shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-[#DDD5CC] px-4">
              <span className="font-serif-editorial text-base font-semibold">{BRAND.name}</span>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileOpen(false)}
                className="rounded p-1.5 text-[#5A4F48]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      setMobileOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-left text-xs font-bold ${
                      active ? 'bg-[#171614] text-white' : 'text-[#5A4F48]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-[#DDD5CC] p-4">
              <p className="text-xs font-bold text-[#171614]">{user.name}</p>
              <p className="text-[11px] text-[#5A4F48]">{roleBadge}</p>
              <button
                type="button"
                onClick={onSignOut}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[#DDD5CC] bg-white px-3 py-2 text-xs font-bold"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#DDD5CC] bg-[#FAF7F4]/95 px-4 backdrop-blur-sm sm:h-16 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
              className="rounded-md border border-[#DDD5CC] bg-white p-1.5 text-[#171614] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="font-serif-editorial text-base font-semibold text-[#171614] lg:hidden">
              {BRAND.name}
            </span>
            <span className="hidden rounded-full border border-[#DDD5CC] bg-white px-2.5 py-0.5 font-mono-editorial text-[10px] uppercase tracking-wider text-[#5A4F48] lg:inline-block">
              {roleBadge}
            </span>
          </div>

          <div className="relative flex items-center gap-3">
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => {
                setNotifOpen((prev) => !prev);
                if (!notifOpen && unreadCount > 0) {
                  void markNotificationsRead().then(() => {
                    setUnreadCount(0);
                    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
                  });
                }
              }}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#DDD5CC] bg-white text-[#171614] transition-colors hover:border-[#9A3B1B]"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#9A3B1B] px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-11 z-40 w-80 max-w-[90vw] rounded-md border border-[#DDD5CC] bg-white p-3 shadow-lg">
                <div className="mb-2 flex items-center justify-between border-b border-[#DDD5CC] pb-2">
                  <span className="text-xs font-bold text-[#171614]">Notifications</span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-[11px] text-[#5A4F48] hover:text-[#171614]"
                  >
                    Close
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[#5A4F48]">
                    No notifications yet.
                  </p>
                ) : (
                  <ul className="max-h-72 space-y-2 overflow-y-auto">
                    {notifications.map((n) => (
                      <li key={n.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            onNavigateLink?.(n.linkView, n.linkId);
                          }}
                          className={`w-full rounded border p-2.5 text-left text-xs transition-colors hover:border-[#9A3B1B] ${
                            n.isRead
                              ? 'border-[#DDD5CC] bg-[#FAF7F4]'
                              : 'border-[#9A3B1B]/40 bg-[#F9E5DD]/40'
                          }`}
                        >
                          <p className="font-bold text-[#171614]">{n.title}</p>
                          <p className="mt-0.5 text-[11px] leading-snug text-[#5A4F48]">{n.body}</p>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
