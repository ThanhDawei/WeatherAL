import { Activity, AlertTriangle, BrainCircuit, LogIn, LogOut, Satellite, ShieldCheck } from 'lucide-react';
import type { AuthSession } from '../../types';

export type ActiveTab = 'overview' | 'alerts' | 'ml' | 'cv';

interface HeaderNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  activeAlertsCount: number;
  session: AuthSession | null;
  onOpenLogin: () => void;
  onLogout: () => void;
  isLiveConnected: boolean;
}

export function HeaderNav({
  activeTab,
  onSelectTab,
  activeAlertsCount,
  session,
  onOpenLogin,
  onLogout,
  isLiveConnected,
}: HeaderNavProps) {
  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'overview', label: 'Bản đồ & Giám sát', icon: <Activity className="w-4 h-4" /> },
    {
      id: 'alerts',
      label: 'Cảnh báo & Ngưỡng',
      icon: <AlertTriangle className="w-4 h-4" />,
      badge: activeAlertsCount > 0 ? activeAlertsCount : undefined,
    },
    { id: 'ml', label: 'Dự báo ML (XGBoost/RF)', icon: <BrainCircuit className="w-4 h-4" /> },
    { id: 'cv', label: 'Ảnh Vệ tinh & IoU Lab', icon: <Satellite className="w-4 h-4" /> },
  ];

  return (
    <header className="sticky top-0 z-[1000] border-b border-slate-800 bg-slate-950/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 shadow-lg shadow-cyan-500/20">
            <ShieldCheck className="h-6 w-6 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-white">WeatherAL</h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  isLiveConnected
                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                    : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${isLiveConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                {isLiveConnected ? 'Realtime Live' : 'Polling Mode'}
              </span>
            </div>
            <p className="text-xs text-slate-400">Hệ thống Dự báo Thiên tai & Cảnh báo Sớm Đa tầng</p>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-1.5">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40 shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white border border-transparent'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {session ? (
            <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5">
              <div className="text-right">
                <div className="text-xs font-semibold text-white">{session.username}</div>
                <div className="text-[10px] uppercase tracking-wider text-cyan-400">{session.role}</div>
              </div>
              <button
                onClick={onLogout}
                title="Đăng xuất"
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-400"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={onOpenLogin}
              className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 border border-slate-700"
            >
              <LogIn className="h-4 w-4 text-cyan-400" />
              Đăng nhập (RBAC)
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
