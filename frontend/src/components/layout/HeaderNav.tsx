import { useMemo, useState } from 'react';
import { Activity, Bell, LogIn, LogOut, Menu, Search, X } from 'lucide-react';
import type { AuthSession, StationDto } from '../../types';

export type ActiveTab = 'overview' | 'alerts' | 'ml' | 'cv';

interface HeaderNavProps {
  activeAlertsCount: number;
  session: AuthSession | null;
  stations: StationDto[];
  onSelectStation: (stationId: string) => void;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenLogin: () => void;
  onLogout: () => void;
  onToggleSidebar: () => void;
}

export function HeaderNav({
  activeAlertsCount,
  session,
  stations,
  onSelectStation,
  onSelectTab,
  onOpenLogin,
  onLogout,
  onToggleSidebar,
}: HeaderNavProps) {
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return stations
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.region.toLowerCase().includes(q) ||
          s.riverBasin.toLowerCase().includes(q) ||
          s.stationCode.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [query, stations]);

  const initials = session
    ? session.fullName
        .split(' ')
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : '';

  return (
    <header className="sticky top-0 z-[1000] flex h-[72px] items-center justify-between border-b border-[#dce2df] bg-white px-5 lg:px-8">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Mở menu"
          className="grid h-9 w-9 place-items-center rounded-xl text-[#173e36] hover:bg-[#f4f6f5] lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('overview')}
          className="flex items-center gap-3 text-left"
        >
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#173e36] text-white">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[15px] font-semibold leading-5 tracking-[-.02em] text-[#142622]">
              WeatherAL
            </div>
            <div className="text-[10px] uppercase tracking-[.18em] text-[#71827d]">
              Forecast Intelligence
            </div>
          </div>
        </button>
      </div>

      {/* Location Search */}
      <div className="relative hidden w-[320px] md:block">
        <div className="flex h-10 items-center gap-2 rounded-full border border-[#e2e7e5] bg-[#f4f6f5] px-4 text-[#73827e] focus-within:border-[#9fb5ae] focus-within:bg-white">
          <Search className="h-4 w-4 shrink-0" />
          <input
            value={query}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm trạm quan trắc, tỉnh, lưu vực..."
            className="w-full bg-transparent text-sm text-[#142622] outline-none placeholder:text-[#8c9894]"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} className="text-[#8c9894] hover:text-[#142622]">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {searchFocused && matches.length > 0 && (
          <div className="absolute left-0 right-0 top-12 z-50 overflow-hidden rounded-2xl border border-[#dce2df] bg-white py-1.5 shadow-xl">
            {matches.map((st) => (
              <button
                key={st.id}
                type="button"
                onMouseDown={() => {
                  onSelectStation(st.id);
                  onSelectTab('overview');
                  setQuery('');
                }}
                className="flex w-full items-center justify-between px-4 py-2 text-left text-xs hover:bg-[#f4f7f5]"
              >
                <div>
                  <div className="font-medium text-[#142622]">{st.name}</div>
                  <div className="text-[11px] text-[#72817c]">
                    {st.stationCode} · {st.riverBasin}
                  </div>
                </div>
                <span className="font-medium text-[#2e685a]">
                  {(st.lastTemperatureCelsius ?? 0).toFixed(1)}°C
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Right Actions */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => onSelectTab('alerts')}
          aria-label="Cảnh báo"
          title="Xem danh sách cảnh báo"
          className="header-button relative"
        >
          <Bell className="h-[18px] w-[18px]" />
          {activeAlertsCount > 0 && (
            <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#f4573f]" />
          )}
        </button>

        {session ? (
          <div className="flex items-center gap-2 rounded-full border border-[#e1e6e4] bg-[#f4f6f5] py-1 pl-1.5 pr-2.5">
            <div className="grid h-7 w-7 place-items-center rounded-full bg-[#dce9e2] text-[11px] font-semibold text-[#235347]">
              {initials}
            </div>
            <div className="hidden text-left leading-tight sm:block">
              <div className="text-xs font-medium text-[#142622]">{session.username}</div>
              <div className="text-[10px] text-[#71827d]">{session.role}</div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Đăng xuất"
              className="ml-1 rounded-full p-1 text-[#71827d] hover:bg-white hover:text-[#f4573f]"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenLogin}
            className="flex h-9 items-center gap-1.5 rounded-full bg-[#173e36] px-4 text-xs font-medium text-white transition-colors hover:bg-[#214b42]"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Đăng nhập</span>
          </button>
        )}
      </div>
    </header>
  );
}
