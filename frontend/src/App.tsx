import { useCallback, useEffect, useMemo, useState } from 'react';
import * as signalR from '@microsoft/signalr';
import {
  Activity,
  AlertOctagon,
  CheckCircle2,
  ChevronDown,
  Clock,
  Droplets,
  MapPin,
  SlidersHorizontal,
  Wind,
  X,
} from 'lucide-react';
import { api, getStoredAuth, setStoredAuth } from './api/client';
import { AlertsView } from './components/alerts/AlertsView';
import { CvErrorAnalysisView } from './components/cv/CvErrorAnalysisView';
import { HeaderNav, type ActiveTab } from './components/layout/HeaderNav';
import { SidebarNav } from './components/layout/SidebarNav';
import { DisasterMap } from './components/map/DisasterMap';
import { MlEarlyWarningView } from './components/ml/MlEarlyWarningView';
import { StationTelemetryCharts } from './components/telemetry/StationTelemetryCharts';
import { SimulationPanel } from './components/worker/SimulationPanel';
import type {
  AlertDto,
  AuthSession,
  DashboardOverviewDto,
  SensorReadingDto,
  SimulationConfigDto,
  SimulationScenario,
  StationDto,
} from './types';

const SCENARIO_LABELS: Record<string, string> = {
  Normal: 'Bình thường',
  HeavyRain: 'Mưa lớn',
  FlashFlood: 'Lũ quét / Bão',
  Heatwave: 'Nắng nóng',
  CsvReplay: 'NOAA CSV',
};

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [simBarOpen, setSimBarOpen] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(() => getStoredAuth());
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginUsername, setLoginUsername] = useState('operator');
  const [loginPassword, setLoginPassword] = useState('Operator@123');
  const [loginError, setLoginError] = useState<string | null>(null);

  const [overview, setOverview] = useState<DashboardOverviewDto | null>(null);
  const [stations, setStations] = useState<StationDto[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);
  const [stationReadings, setStationReadings] = useState<SensorReadingDto[]>([]);
  const [alerts, setAlerts] = useState<AlertDto[]>([]);
  const [simConfig, setSimConfig] = useState<SimulationConfigDto | null>(null);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [toastAlert, setToastAlert] = useState<AlertDto | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [ov, stList, alList, sim] = await Promise.all([
        api.getDashboardOverview(),
        api.getStations(),
        api.getAlerts(),
        api.getSimulation(),
      ]);
      setOverview(ov);
      setStations(stList);
      setAlerts(alList);
      setSimConfig(sim);
      setSelectedStationId((prev) => prev ?? (stList[0]?.id ?? null));
    } catch {
      // Backend still starting
    }
  }, []);

  const loadStationTelemetry = useCallback(async (stationId: string) => {
    try {
      const data = await api.getStationTelemetry(stationId, 6, 45);
      setStationReadings(data);
    } catch {
      // Ignore transient
    }
  }, []);

  useEffect(() => {
    loadAll();
    const timer = setInterval(loadAll, 4000);
    return () => clearInterval(timer);
  }, [loadAll]);

  useEffect(() => {
    if (!selectedStationId) return;
    loadStationTelemetry(selectedStationId);
  }, [selectedStationId, loadStationTelemetry]);

  useEffect(() => {
    const conn = new signalR.HubConnectionBuilder()
      .withUrl('/hubs/telemetry')
      .withAutomaticReconnect()
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    conn.on(
      'TelemetryReceived',
      (payload: { station: StationDto; reading: SensorReadingDto; newAlert?: AlertDto | null }) => {
        setStations((prev) => prev.map((s) => (s.id === payload.station.id ? payload.station : s)));

        setSelectedStationId((currentSelected) => {
          if (currentSelected === payload.station.id) {
            setStationReadings((prev) => [...prev.slice(-44), payload.reading]);
          }
          return currentSelected;
        });

        if (payload.newAlert) {
          setAlerts((prev) => [payload.newAlert!, ...prev.slice(0, 49)]);
          setToastAlert(payload.newAlert);
        }
      }
    );

    conn
      .start()
      .then(() => setIsLiveConnected(true))
      .catch(() => setIsLiveConnected(false));

    conn.onreconnected(() => setIsLiveConnected(true));
    conn.onclose(() => setIsLiveConnected(false));

    return () => {
      conn.stop().catch(() => {});
    };
  }, []);

  const selectedStation = useMemo(
    () => stations.find((s) => s.id === selectedStationId) ?? stations[0] ?? null,
    [stations, selectedStationId]
  );

  // Rank stations by severity then ML probability for Figma-style "Priority alerts / stations" panel
  const rankedStations = useMemo(() => {
    const weight = (s: StationDto['status']) =>
      s === 'Critical' ? 3 : s === 'Warning' ? 2 : s === 'Offline' ? 1 : 0;
    return [...stations].sort((a, b) => {
      const dw = weight(b.status) - weight(a.status);
      if (dw !== 0) return dw;
      return (b.lastMlFloodProbability ?? 0) - (a.lastMlFloodProbability ?? 0);
    });
  }, [stations]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    try {
      const res = await api.login(loginUsername, loginPassword);
      setStoredAuth(res);
      setSession(res);
      setLoginOpen(false);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Đăng nhập thất bại');
    }
  };

  const quickLoginOperator = async () => {
    const res = await api.login('operator', 'Operator@123');
    setStoredAuth(res);
    setSession(res);
  };

  const handleLogout = () => {
    setStoredAuth(null);
    setSession(null);
  };

  const handleUpdateScenario = async (scenario: SimulationScenario, targetStationCode?: string | null) => {
    const updated = await api.updateSimulation(scenario, targetStationCode);
    setSimConfig(updated);
    await loadAll();
  };

  const handleInjectBurst = async (station: StationDto) => {
    await api.injectTestReading({
      stationCode: station.stationCode,
      temperatureCelsius: 23.8,
      humidityPercent: 98.0,
      rainfallMmPerHour: station.dangerRainfallMmPerHour + 22,
      waterLevelMeters: station.dangerWaterLevelMeters + 0.65,
      windSpeedKmh: 68.0,
      pressureHpa: 988.0,
      soilMoisturePercent: 94.0,
    });
    await loadAll();
    await loadStationTelemetry(station.id);
  };

  const currentScenarioKey = simConfig?.scenario ?? overview?.currentSimulationScenario ?? 'Normal';
  const currentScenarioLabel = SCENARIO_LABELS[currentScenarioKey] ?? currentScenarioKey;
  const alertedStationsCount = (overview?.criticalStations ?? 0) + (overview?.warningStations ?? 0);

  return (
    <div className="min-h-screen bg-[#eef1f0] text-[#142622]">
      <HeaderNav
        activeAlertsCount={overview?.activeAlertsCount ?? 0}
        session={session}
        stations={stations}
        onSelectStation={setSelectedStationId}
        onSelectTab={setActiveTab}
        onOpenLogin={() => setLoginOpen(true)}
        onLogout={handleLogout}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
      />

      <div className="flex">
        <SidebarNav
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          activeAlertsCount={overview?.activeAlertsCount ?? 0}
          isLiveConnected={isLiveConnected}
          scenario={currentScenarioLabel}
          totalReadings24h={overview?.totalReadings24h ?? 0}
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
        />

        <main className="mx-auto min-w-0 max-w-[1700px] flex-1 p-4 md:p-6 lg:p-8">
          {/* Live Toast Banner */}
          {toastAlert && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-[#f4573f]/35 bg-[#fef0ed] px-4 py-3 text-xs text-[#9c2a19] shadow-sm">
              <div className="flex items-center gap-2.5">
                <AlertOctagon className="h-4 w-4 shrink-0 animate-pulse text-[#f4573f]" />
                <span>
                  <b className="font-semibold">{toastAlert.title}:</b> {toastAlert.message}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setToastAlert(null)}
                className="text-[#c73c26] hover:text-[#142622]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {activeTab === 'overview' && (
            <>
              {/* Editorial Page Header matching Figma */}
              <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <p className="mb-2 flex items-center gap-1.5 text-xs text-[#657771]">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isLiveConnected ? 'bg-[#5ac890]' : 'bg-[#f59e42]'
                      }`}
                    />
                    {isLiveConnected ? 'Dữ liệu trực tiếp' : 'Đang kết nối'} · Kịch bản: {currentScenarioLabel}
                  </p>
                  <h1 className="text-3xl font-medium leading-tight tracking-[-.045em] text-[#142622] md:text-[38px]">
                    Dự báo thiên tai Việt Nam
                  </h1>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Station Quick Dropdown Pill matching Figma */}
                  <div className="relative flex h-10 items-center rounded-xl border border-[#dce2df] bg-white px-3.5 shadow-sm transition-colors hover:border-[#aebbb6]">
                    <MapPin className="mr-2 h-4 w-4 text-[#173e36]" />
                    <select
                      value={selectedStation?.id ?? ''}
                      onChange={(e) => setSelectedStationId(e.target.value)}
                      style={{ appearance: 'none', WebkitAppearance: 'none', MozAppearance: 'none' }}
                      className="bg-transparent pr-6 text-sm font-medium text-[#142622] outline-none"
                    >
                      {stations.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-[#72817c]" />
                  </div>

                  {/* Compact Toggle for Worker Scenario Simulator */}
                  <button
                    type="button"
                    onClick={() => setSimBarOpen((v) => !v)}
                    className={`flex h-10 items-center gap-2 rounded-xl border px-3.5 text-sm font-medium shadow-sm transition-colors ${
                      simBarOpen
                        ? 'border-[#173e36] bg-[#173e36] text-white'
                        : 'border-[#dce2df] bg-white text-[#142622] hover:border-[#aebbb6]'
                    }`}
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                    <span>Kịch bản</span>
                  </button>
                </div>
              </div>

              {simBarOpen && (
                <SimulationPanel
                  config={simConfig}
                  stations={stations}
                  selectedStation={selectedStation}
                  session={session}
                  onUpdateScenario={handleUpdateScenario}
                  onInjectBurst={handleInjectBurst}
                  onQuickLoginOperator={quickLoginOperator}
                />
              )}

              {/* 4 Clean KPI Cards matching Figma */}
              <section className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
                <MetricCard
                  label="Trạm đang cảnh báo"
                  value={String(alertedStationsCount)}
                  change={`${overview?.criticalStations ?? 0} Nguy hiểm · ${overview?.warningStations ?? 0} Cảnh báo`}
                  color={alertedStationsCount > 0 ? '#f4573f' : '#56ad8b'}
                />
                <MetricCard
                  label="Cảnh báo đang mở"
                  value={String(overview?.activeAlertsCount ?? 0)}
                  change="Chờ xác nhận xử lý"
                  color="#f59e42"
                />
                <MetricCard
                  label="Đỉnh mưa 24h"
                  value={`${(overview?.peakRainfallMmPerHour ?? 0).toFixed(1)} mm/h`}
                  change={`ML Max Risk: ${((overview?.highestFloodRiskProbability ?? 0) * 100).toFixed(0)}% · Đỉnh nước ${(overview?.peakWaterLevelMeters ?? 0).toFixed(2)}m`}
                  color="#3b8fff"
                />
                <MetricCard
                  label="Trạm quan trắc"
                  value={String(overview?.totalStations ?? stations.length)}
                  change={`${overview?.safeStations ?? 0} An toàn · ${overview?.totalReadings24h ?? 0} bản ghi 24h`}
                  color="#56ad8b"
                />
              </section>

              {/* Main 2-Column Split: Live Map + Priority Stations */}
              <section className="mb-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_370px]">
                <DisasterMap
                  stations={stations}
                  selectedStationId={selectedStation?.id ?? null}
                  onSelectStation={setSelectedStationId}
                />

                {/* Priority Stations Card matching Figma "Priority alerts" */}
                <div className="flex h-[520px] flex-col rounded-[20px] border border-[#dfe5e2] bg-white p-5 shadow-sm">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h2 className="text-lg font-medium tracking-[-.02em] text-[#142622]">
                        Trạm ưu tiên
                      </h2>
                      <p className="mt-0.5 text-xs text-[#72817c]">
                        Xếp hạng theo rủi ro ML &amp; ngưỡng
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('alerts')}
                      className="text-xs font-medium text-[#2e685a] hover:underline"
                    >
                      Xem cảnh báo
                    </button>
                  </div>

                  <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
                    {rankedStations.map((st) => {
                      const isSelected = st.id === selectedStation?.id;
                      const accent =
                        st.status === 'Critical'
                          ? '#f4573f'
                          : st.status === 'Warning'
                          ? '#f59e42'
                          : '#56ad8b';
                      const levelText =
                        st.status === 'Critical'
                          ? 'Nguy hiểm'
                          : st.status === 'Warning'
                          ? 'Cảnh báo'
                          : 'An toàn';
                      const mlPct = ((st.lastMlFloodProbability ?? 0) * 100).toFixed(0);
                      const isStormy = (st.lastWindSpeedKmh ?? 0) >= 35;

                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setSelectedStationId(st.id)}
                          className={`w-full rounded-xl border p-3.5 text-left transition-all ${
                            isSelected
                              ? 'border-[#9fb5ae] bg-[#f4f7f5] shadow-sm'
                              : 'border-[#e8ecea] bg-white hover:border-[#c9d3cf]'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <span
                              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg"
                              style={{ color: accent, background: `${accent}18` }}
                            >
                              {isStormy ? (
                                <Wind className="h-[17px] w-[17px]" />
                              ) : (st.lastRainfallMmPerHour ?? 0) >= 15 ? (
                                <Droplets className="h-[17px] w-[17px]" />
                              ) : (
                                <Activity className="h-[17px] w-[17px]" />
                              )}
                            </span>

                            <span className="min-w-0 flex-1">
                              <span className="flex items-center justify-between gap-2">
                                <strong className="truncate text-sm font-medium text-[#142622]">
                                  {st.name}
                                </strong>
                                <span
                                  className="shrink-0 text-[10px] font-semibold uppercase tracking-wide"
                                  style={{ color: accent }}
                                >
                                  {levelText}
                                </span>
                              </span>

                              <span className="mt-0.5 block text-xs text-[#52645e]">
                                {st.riverBasin} · {(st.lastTemperatureCelsius ?? 0).toFixed(1)}°C ·{' '}
                                {(st.lastWindSpeedKmh ?? 0).toFixed(0)} km/h
                              </span>

                              <span className="mt-1.5 block text-[11px] text-[#8a9793]">
                                Nước {(st.lastWaterLevelMeters ?? 0).toFixed(2)}m · Mưa{' '}
                                {(st.lastRainfallMmPerHour ?? 0).toFixed(1)}mm/h · ML {mlPct}%
                              </span>
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[#e6ebe8] pt-3.5 text-xs">
                    <span className="flex items-center gap-1.5 text-[#75847f]">
                      <Clock className="h-3.5 w-3.5" /> Chu kỳ cảm biến
                    </span>
                    <span className="font-medium text-[#142622]">
                      {simConfig?.intervalSeconds ?? 3} giây / lần
                    </span>
                  </div>
                </div>
              </section>

              {/* Bottom Selected Station Telemetry Card */}
              <StationTelemetryCharts station={selectedStation} readings={stationReadings} />

              <p className="mt-5 text-center text-[11px] text-[#84918d]">
                Dự báo mang tính xác suất hỗ trợ cảnh báo sớm và cần kết hợp với chỉ đạo của cơ quan phòng chống thiên tai địa phương.
              </p>
            </>
          )}

          {activeTab === 'alerts' && (
            <AlertsView
              alerts={alerts}
              stations={stations}
              session={session}
              onRefresh={loadAll}
              onQuickLoginOperator={quickLoginOperator}
            />
          )}

          {activeTab === 'ml' && <MlEarlyWarningView />}

          {activeTab === 'cv' && (
            <CvErrorAnalysisView session={session} onQuickLoginOperator={quickLoginOperator} />
          )}
        </main>
      </div>

      {/* Clean Light Login Modal */}
      {loginOpen && (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-[#091b17]/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[20px] border border-[#dce2df] bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#142622]">Đăng nhập Hệ thống</h3>
                <p className="text-xs text-[#72817c]">Phân quyền JWT RBAC (Admin / Operator / Viewer)</p>
              </div>
              <button
                type="button"
                onClick={() => setLoginOpen(false)}
                className="rounded-lg p-1 text-[#72817c] hover:bg-[#f4f6f5] hover:text-[#142622]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 space-y-1.5 rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] p-3 text-xs">
              <div className="font-medium text-[#173e36]">Tài khoản Demo (Click để điền nhanh):</div>
              <div className="flex flex-wrap gap-2 pt-1">
                {[
                  { u: 'admin', p: 'Admin@123', label: 'Admin' },
                  { u: 'operator', p: 'Operator@123', label: 'Operator' },
                  { u: 'viewer', p: 'Viewer@123', label: 'Viewer' },
                ].map((acc) => (
                  <button
                    key={acc.u}
                    type="button"
                    onClick={() => {
                      setLoginUsername(acc.u);
                      setLoginPassword(acc.p);
                    }}
                    className="rounded-lg border border-[#dce2df] bg-white px-2.5 py-1 text-[11px] font-medium text-[#142622] hover:border-[#173e36]"
                  >
                    {acc.label} ({acc.u})
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleLogin} className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-medium text-[#52645e]">Tên đăng nhập</span>
                <input
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  className="w-full rounded-xl border border-[#dce2df] bg-[#f4f6f5] px-3.5 py-2.5 text-sm text-[#142622] outline-none focus:border-[#173e36] focus:bg-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-[#52645e]">Mật khẩu</span>
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#dce2df] bg-[#f4f6f5] px-3.5 py-2.5 text-sm text-[#142622] outline-none focus:border-[#173e36] focus:bg-white"
                />
              </label>
              {loginError && <div className="text-[#f4573f]">{loginError}</div>}
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#173e36] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#214b42]"
              >
                <CheckCircle2 className="h-4 w-4" /> Đăng nhập
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  change,
  color,
}: {
  label: string;
  value: string;
  change: string;
  color: string;
}) {
  return (
    <div className="rounded-2xl border border-[#dfe5e2] bg-white p-4 shadow-sm md:p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs text-[#6c7b76]">{label}</p>
        <span className="h-2 w-2 rounded-full" style={{ background: color }} />
      </div>
      <p className="mt-3 text-2xl font-medium tracking-[-.04em] text-[#142622] md:text-3xl">
        {value}
      </p>
      <p className="mt-1.5 text-[11px] text-[#82908b]">{change}</p>
    </div>
  );
}

export default App;
