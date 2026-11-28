import { AlertTriangle, BrainCircuit, Layers, Satellite, ShieldCheck } from 'lucide-react';
import type { ActiveTab } from './HeaderNav';

interface SidebarNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  activeAlertsCount: number;
  isLiveConnected: boolean;
  scenario: string;
  totalReadings24h: number;
  open: boolean;
  onClose: () => void;
}

export function SidebarNav({
  activeTab,
  onSelectTab,
  activeAlertsCount,
  isLiveConnected,
  scenario,
  totalReadings24h,
  open,
  onClose,
}: SidebarNavProps) {
  const handleNav = (tab: ActiveTab) => {
    onSelectTab(tab);
    onClose();
  };

  return (
    <>
      {open && (
        <div
          onClick={onClose}
          className="fixed inset-0 top-[72px] z-[940] bg-[#091b17]/25 backdrop-blur-[1px] lg:hidden"
        />
      )}

      <aside
        className={`${
          open ? 'translate-x-0' : '-translate-x-full'
        } fixed top-[72px] z-[950] flex h-[calc(100vh-72px)] w-[232px] shrink-0 flex-col bg-[#173e36] p-4 text-white transition-transform lg:sticky lg:translate-x-0`}
      >
        <nav className="space-y-1">
          <NavItem
            icon={<Layers className="h-[17px] w-[17px]" />}
            label="Tổng quan"
            active={activeTab === 'overview'}
            onClick={() => handleNav('overview')}
          />
          <NavItem
            icon={<AlertTriangle className="h-[17px] w-[17px]" />}
            label="Cảnh báo"
            active={activeTab === 'alerts'}
            badge={activeAlertsCount > 0 ? String(activeAlertsCount) : undefined}
            onClick={() => handleNav('alerts')}
          />
        </nav>

        <div className="mb-3 mt-8 px-3 text-[10px] uppercase tracking-[.16em] text-[#8eaaa3]">
          Intelligence
        </div>
        <nav className="space-y-1">
          <NavItem
            icon={<BrainCircuit className="h-[17px] w-[17px]" />}
            label="Phân tích ML"
            active={activeTab === 'ml'}
            onClick={() => handleNav('ml')}
          />
          <NavItem
            icon={<Satellite className="h-[17px] w-[17px]" />}
            label="Ảnh Vệ tinh & IoU"
            active={activeTab === 'cv'}
            onClick={() => handleNav('cv')}
          />
        </nav>

        <div className="mt-auto rounded-2xl border border-[#315c52] bg-[#214b42] p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#d5f36b] text-[#173e36]">
              <ShieldCheck className="h-[17px] w-[17px]" />
            </span>
            <span className="text-[10px] tracking-wider text-[#9ab3ad]">SYSTEM</span>
          </div>
          <p className="text-sm font-medium text-white">
            {isLiveConnected ? 'Hệ thống hoạt động' : 'Đang kết nối lại...'}
          </p>
          <p className="mt-1 text-[11px] text-[#a9bdb8]">
            Kịch bản: <span className="text-[#d5f36b]">{scenario}</span> · {totalReadings24h} gói tin
          </p>
        </div>
      </aside>
    </>
  );
}

function NavItem({
  icon,
  label,
  active,
  badge,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  badge?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-11 w-full items-center gap-3 rounded-xl px-3 text-sm transition-colors ${
        active
          ? 'bg-[#d5f36b] font-medium text-[#173e36]'
          : 'text-[#b7c9c4] hover:bg-[#214b42] hover:text-white'
      }`}
    >
      {icon}
      <span>{label}</span>
      {badge && (
        <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-[#f4573f] px-1.5 text-[10px] font-semibold text-white">
          {badge}
        </span>
      )}
    </button>
  );
}
