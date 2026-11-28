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
      <div className="flex h-48 items-center justify-center rounded-[20px] border border-[#dfe5e2] bg-white text-sm text-[#72817c] shadow-sm">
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
    mlRiskPct: Number((r.mlFloodProbability * 100).toFixed(1)),
  }));

  const riskBadge =
    station.status === 'Critical'
      ? { text: 'Mức rủi ro: Nguy hiểm', cls: 'bg-[#fef0ed] text-[#c73c26]' }
      : station.status === 'Warning'
      ? { text: 'Mức rủi ro: Cảnh báo', cls: 'bg-[#fff3eb] text-[#b75c2a]' }
      : { text: 'Mức rủi ro: An toàn', cls: 'bg-[#edf8f2] text-[#236a4a]' };

  return (
    <section className="rounded-[20px] border border-[#dfe5e2] bg-white p-5 shadow-sm md:p-6">
      {/* Header matching Figma bottom card */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium tracking-[-.02em] text-[#142622]">
            Theo dõi cục bộ · {station.name}
          </h2>
          <p className="mt-0.5 text-xs text-[#72817c]">
            {station.stationCode} · {station.riverBasin} · {station.latitude.toFixed(2)}° N,{' '}
            {station.longitude.toFixed(2)}° E
          </p>
        </div>
        <span className={`rounded-full px-3.5 py-1.5 text-xs font-medium ${riskBadge.cls}`}>
          {riskBadge.text}
        </span>
      </div>

      {/* 5 Live Metric Pills */}
      <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[#6c7b76]">
            <Waves className="h-3.5 w-3.5 text-[#173e36]" /> Mực nước
          </div>
          <div className="mt-1.5 text-lg font-medium tracking-[-.03em] text-[#142622]">
            {(station.lastWaterLevelMeters ?? 0).toFixed(2)}m
            <span className="ml-1 text-[11px] font-normal text-[#82908b]">
              / {station.dangerWaterLevelMeters}m
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[#6c7b76]">
            <Droplets className="h-3.5 w-3.5 text-[#3b8fff]" /> Lượng mưa
          </div>
          <div className="mt-1.5 text-lg font-medium tracking-[-.03em] text-[#142622]">
            {(station.lastRainfallMmPerHour ?? 0).toFixed(1)}{' '}
            <span className="text-xs font-normal text-[#82908b]">mm/h</span>
          </div>
        </div>

        <div className="rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[#6c7b76]">
            <Thermometer className="h-3.5 w-3.5 text-[#f59e42]" /> Nhiệt độ
          </div>
          <div className="mt-1.5 text-lg font-medium tracking-[-.03em] text-[#142622]">
            {(station.lastTemperatureCelsius ?? 0).toFixed(1)}°C
          </div>
        </div>

        <div className="rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[#6c7b76]">
            <Wind className="h-3.5 w-3.5 text-[#2e685a]" /> Tốc độ gió
          </div>
          <div className="mt-1.5 text-lg font-medium tracking-[-.03em] text-[#142622]">
            {(station.lastWindSpeedKmh ?? 0).toFixed(1)}{' '}
            <span className="text-xs font-normal text-[#82908b]">km/h</span>
          </div>
        </div>

        <div className="rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[#6c7b76]">
            <Gauge className="h-3.5 w-3.5 text-[#f4573f]" /> ML Flood Risk
          </div>
          <div className="mt-1.5 text-lg font-medium tracking-[-.03em] text-[#f4573f]">
            {((station.lastMlFloodProbability ?? 0) * 100).toFixed(1)}%
          </div>
        </div>
      </div>

      {/* 3 Compact Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-[#e7ebe9] bg-[#fafcfb] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-xs font-medium text-[#142622]">Mực nước (m)</h4>
            <span className="text-[11px] font-medium text-[#f4573f]">
              Ngưỡng Đỏ: {station.dangerWaterLevelMeters}m
            </span>
          </div>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="waterGradLight" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#173e36" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#173e36" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e8edeb" />
                <XAxis dataKey="time" tick={{ fill: '#72817c', fontSize: 10 }} minTickGap={24} />
                <YAxis tick={{ fill: '#72817c', fontSize: 10 }} domain={[0, 'auto']} width={34} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#dfe5e2',
                    borderRadius: '10px',
                    fontSize: 12,
                    color: '#142622',
                  }}
                />
                <ReferenceLine y={station.warningWaterLevelMeters} stroke="#f59e42" strokeDasharray="4 4" />
                <ReferenceLine y={station.dangerWaterLevelMeters} stroke="#f4573f" strokeDasharray="4 4" />
                <Area
                  type="monotone"
                  dataKey="waterLevel"
                  name="Mực nước (m)"
                  stroke="#173e36"
                  fill="url(#waterGradLight)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#e7ebe9] bg-[#fafcfb] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-xs font-medium text-[#142622]">Lượng mưa &amp; Xác suất Lũ ML</h4>
            <span className="text-[11px] text-[#72817c]">mm/h · %</span>
          </div>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e8edeb" />
                <XAxis dataKey="time" tick={{ fill: '#72817c', fontSize: 10 }} minTickGap={24} />
                <YAxis yAxisId="left" tick={{ fill: '#3b8fff', fontSize: 10 }} width={32} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={{ fill: '#f4573f', fontSize: 10 }} width={32} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#dfe5e2',
                    borderRadius: '10px',
                    fontSize: 12,
                  }}
                />
                <Line yAxisId="left" type="monotone" dataKey="rainfall" name="Lượng mưa (mm/h)" stroke="#3b8fff" strokeWidth={2} dot={false} />
                <Line yAxisId="right" type="monotone" dataKey="mlRiskPct" name="ML Risk (%)" stroke="#f4573f" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#e7ebe9] bg-[#fafcfb] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-xs font-medium text-[#142622]">Nhiệt độ &amp; Tốc độ Gió</h4>
            <span className="text-[11px] text-[#72817c]">°C · km/h</span>
          </div>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e8edeb" />
                <XAxis dataKey="time" tick={{ fill: '#72817c', fontSize: 10 }} minTickGap={24} />
                <YAxis yAxisId="temp" domain={[15, 45]} tick={{ fill: '#f59e42', fontSize: 10 }} width={30} />
                <YAxis yAxisId="wind" orientation="right" domain={[0, 'auto']} tick={{ fill: '#2e685a', fontSize: 10 }} width={32} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#dfe5e2',
                    borderRadius: '10px',
                    fontSize: 12,
                  }}
                />
                <Line yAxisId="temp" type="monotone" dataKey="temp" name="Nhiệt độ (°C)" stroke="#f59e42" strokeWidth={2} dot={false} />
                <Line yAxisId="wind" type="monotone" dataKey="windSpeed" name="Gió (km/h)" stroke="#2e685a" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </section>
  );
}
