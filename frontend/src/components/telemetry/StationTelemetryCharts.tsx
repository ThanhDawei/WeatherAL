import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Droplets, Gauge, Thermometer, Waves, Wind } from 'lucide-react';
import type { SensorReadingDto, StationDto } from '../../types';

interface StationTelemetryChartsProps {
  station: StationDto | null;
  readings: SensorReadingDto[];
}

export function StationTelemetryCharts({ station, readings }: StationTelemetryChartsProps) {
  if (!station) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/60 text-sm text-slate-400">
        Chọn một trạm quan trắc trên bản đồ để xem biểu đồ chi tiết.
      </div>
    );
  }

  const chartData = readings.map((r) => ({
    time: new Date(r.timestamp).toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    rainfall: r.rainfallMmPerHour,
    waterLevel: r.waterLevelMeters,
    temp: r.temperatureCelsius,
    windSpeed: r.windSpeedKmh,
    humidity: r.humidityPercent,
    mlRiskPct: Number((r.mlFloodProbability * 100).toFixed(1)),
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div>
          <h3 className="text-base font-bold text-white">{station.name}</h3>
          <p className="text-xs text-slate-400">
            Mã trạm: <span className="font-mono text-cyan-400">{station.stationCode}</span> • Lưu vực: {station.riverBasin} ({station.region})
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              <Waves className="h-3.5 w-3.5 text-cyan-400" /> Mực nước
            </div>
            <div className="text-sm font-bold text-white">
              {(station.lastWaterLevelMeters ?? 0).toFixed(2)}m
              <span className="ml-1 text-[10px] font-normal text-slate-400">/ {station.dangerWaterLevelMeters}m</span>
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              <Droplets className="h-3.5 w-3.5 text-blue-400" /> Lượng mưa
            </div>
            <div className="text-sm font-bold text-white">{(station.lastRainfallMmPerHour ?? 0).toFixed(1)} mm/h</div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              <Thermometer className="h-3.5 w-3.5 text-amber-400" /> Nhiệt độ
            </div>
            <div className="text-sm font-bold text-amber-300">{(station.lastTemperatureCelsius ?? 0).toFixed(1)}°C</div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              <Wind className="h-3.5 w-3.5 text-sky-400" /> Tốc độ gió
            </div>
            <div className="text-sm font-bold text-sky-300">{(station.lastWindSpeedKmh ?? 0).toFixed(1)} km/h</div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              <Gauge className="h-3.5 w-3.5 text-rose-400" /> ML Flood Risk
            </div>
            <div className="text-sm font-bold text-rose-300">
              {((station.lastMlFloodProbability ?? 0) * 100).toFixed(1)}%
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Water Level Chart with Warning & Danger Lines */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Biến thiên Mực nước (m) — Dapper Time-Series
            </h4>
            <span className="text-[11px] text-rose-400">Ngưỡng Đỏ: {station.dangerWaterLevelMeters}m</span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="waterGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="time" tick={{ fill: '#94a3b8', fontSize: 10 }} minTickGap={20} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} domain={[0, 'auto']} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }}
                />
                <ReferenceLine
                  y={station.warningWaterLevelMeters}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  label={{ value: 'Cảnh báo', fill: '#f59e0b', fontSize: 10, position: 'insideTopRight' }}
                />
                <ReferenceLine
                  y={station.dangerWaterLevelMeters}
                  stroke="#ef4444"
                  strokeDasharray="4 4"
                  label={{ value: 'Nguy hiểm', fill: '#ef4444', fontSize: 10, position: 'insideTopRight' }}
                />
                <Area type="monotone" dataKey="waterLevel" name="Mực nước (m)" stroke="#22d3ee" fill="url(#waterGrad)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Rainfall & ML Flood Probability */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Lượng mưa (mm/h) & Xác suất Lũ ML (%)
            </h4>
            <span className="text-[11px] text-cyan-400">XGBoost Early Warning</span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="time" tick={{ fill: '#94a3b8', fontSize: 10 }} minTickGap={20} />
                <YAxis yAxisId="left" tick={{ fill: '#60a5fa', fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={{ fill: '#f87171', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }}
                />
                <Line yAxisId="left" type="monotone" dataKey="rainfall" name="Lượng mưa (mm/h)" stroke="#3b82f6" strokeWidth={2} dot={false} />
                <Line yAxisId="right" type="monotone" dataKey="mlRiskPct" name="Xác suất Lũ ML (%)" stroke="#f43f5e" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Temperature & Wind Speed Chart */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Biến thiên Nhiệt độ (°C) & Tốc độ Gió (km/h) — Khí tượng Bề mặt
          </h4>
          <div className="flex items-center gap-3 text-[11px]">
            <span className="text-amber-400">● Nhiệt độ (°C)</span>
            <span className="text-sky-400">● Tốc độ gió (km/h)</span>
          </div>
        </div>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="time" tick={{ fill: '#94a3b8', fontSize: 10 }} minTickGap={20} />
              <YAxis yAxisId="temp" domain={[15, 45]} tick={{ fill: '#fbbf24', fontSize: 11 }} unit="°" />
              <YAxis yAxisId="wind" orientation="right" domain={[0, 'auto']} tick={{ fill: '#38bdf8', fontSize: 11 }} />
              <Tooltip
                contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }}
              />
              <Line yAxisId="temp" type="monotone" dataKey="temp" name="Nhiệt độ (°C)" stroke="#f59e0b" strokeWidth={2} dot={false} />
              <Line yAxisId="wind" type="monotone" dataKey="windSpeed" name="Tốc độ gió (km/h)" stroke="#38bdf8" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
