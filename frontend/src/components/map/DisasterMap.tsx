import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Flame, Navigation, Tag, Wind } from 'lucide-react';
import type { StationDto } from '../../types';

interface DisasterMapProps {
  stations: StationDto[];
  selectedStationId: string | null;
  onSelectStation: (stationId: string) => void;
}

interface ProjectedStation {
  x: number;
  y: number;
  temp: number;
  windSpeed: number;
  windAngleRad: number;
  rainfall: number;
  status: StationDto['status'];
}

const LEFT_LABEL_STATIONS = new Set(['STN-LC-02', 'STN-HU-04', 'STN-DL-07']);

function getTempColorRgb(temp: number): [number, number, number] {
  // Thermal scale: <=16°C (Blue) -> 22°C (Cyan) -> 26°C (Emerald) -> 30°C (Yellow) -> 34°C (Orange) -> >=39°C (Red)
  const stops: { t: number; rgb: [number, number, number] }[] = [
    { t: 16, rgb: [37, 99, 235] },
    { t: 22, rgb: [6, 182, 212] },
    { t: 26, rgb: [16, 185, 129] },
    { t: 30, rgb: [234, 179, 8] },
    { t: 34, rgb: [249, 115, 22] },
    { t: 39, rgb: [239, 68, 68] },
  ];
  if (temp <= stops[0].t) return stops[0].rgb;
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (temp <= b.t) {
      const f = (temp - a.t) / (b.t - a.t);
      return [
        Math.round(a.rgb[0] + (b.rgb[0] - a.rgb[0]) * f),
        Math.round(a.rgb[1] + (b.rgb[1] - a.rgb[1]) * f),
        Math.round(a.rgb[2] + (b.rgb[2] - a.rgb[2]) * f),
      ];
    }
  }
  return stops[stops.length - 1].rgb;
}

function getTempBadgeHex(temp: number): string {
  if (temp >= 35) return '#fb7185';
  if (temp >= 30) return '#fbbf24';
  if (temp >= 23) return '#34d399';
  return '#38bdf8';
}

function computeWindAngleRad(st: StationDto, allStations: StationDto[]): number {
  // Base monsoon flow modulated spatially; when storms trigger Warning/Critical, wind converges counter-clockwise inward
  const stormCenter =
    allStations.find((s) => s.status === 'Critical') ??
    allStations.find((s) => s.status === 'Warning');

  if (stormCenter && stormCenter.id !== st.id) {
    const dx = stormCenter.longitude - st.longitude;
    const dy = -(stormCenter.latitude - st.latitude); // screen Y points south
    const inward = Math.atan2(dy, dx);
    return inward - 0.58;
  }

  return -2.25 + (st.latitude - 16) * 0.06 + (st.longitude - 106) * 0.05;
}

export function DisasterMap({ stations, selectedStationId, onSelectStation }: DisasterMapProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const thermalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const windCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const projectedRef = useRef<ProjectedStation[]>([]);
  const stationsRef = useRef<StationDto[]>(stations);
  stationsRef.current = stations;

  const [showThermal, setShowThermal] = useState(true);
  const [showWindFlow, setShowWindFlow] = useState(true);
  const [showLabels, setShowLabels] = useState(true);

  const showThermalRef = useRef(showThermal);
  showThermalRef.current = showThermal;

  // Sync Leaflet containerPoint projection, align layer canvases inside weatherOverlayPane, and paint IDW temperature heatmap
  const redrawThermalAndProjection = () => {
    const map = mapRef.current;
    const thermalCanvas = thermalCanvasRef.current;
    const windCanvas = windCanvasRef.current;
    if (!map) return;

    const size = map.getSize();
    const width = size.x;
    const height = size.y;
    const topLeftLayer = map.containerPointToLayerPoint([0, 0]);
    const list = stationsRef.current;

    const projected: ProjectedStation[] = list.map((st) => {
      const pt = map.latLngToContainerPoint([st.latitude, st.longitude]);
      return {
        x: pt.x,
        y: pt.y,
        temp: st.lastTemperatureCelsius ?? 26.5,
        windSpeed: st.lastWindSpeedKmh ?? 12.0,
        windAngleRad: computeWindAngleRad(st, list),
        rainfall: st.lastRainfallMmPerHour ?? 0,
        status: st.status,
      };
    });
    projectedRef.current = projected;

    if (windCanvas) {
      L.DomUtil.setPosition(windCanvas, topLeftLayer);
    }

    if (!thermalCanvas) return;
    L.DomUtil.setPosition(thermalCanvas, topLeftLayer);

    if (thermalCanvas.width !== width || thermalCanvas.height !== height) {
      thermalCanvas.width = width;
      thermalCanvas.height = height;
    }

    const ctx = thermalCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    if (!showThermalRef.current || projected.length === 0 || width <= 0 || height <= 0) {
      return;
    }

    // Coarse grid IDW interpolation (96x64) upscaled smoothly for responsive pan/zoom
    const gw = 96;
    const gh = 64;
    const offscreen = document.createElement('canvas');
    offscreen.width = gw;
    offscreen.height = gh;
    const octx = offscreen.getContext('2d');
    if (!octx) return;

    const imgData = octx.createImageData(gw, gh);
    const data = imgData.data;

    const zoom = map.getZoom();
    const maxInfluencePx = Math.max(125, Math.min(360, 32 * Math.pow(1.42, zoom - 4)));
    const maxInfluenceSq = maxInfluencePx * maxInfluencePx;

    for (let gy = 0; gy < gh; gy++) {
      const py = ((gy + 0.5) / gh) * height;
      for (let gx = 0; gx < gw; gx++) {
        const px = ((gx + 0.5) / gw) * width;

        let weightSum = 0;
        let tempSum = 0;
        let minDistSq = Infinity;

        for (let i = 0; i < projected.length; i++) {
          const s = projected[i];
          const dx = px - s.x;
          const dy = py - s.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < minDistSq) minDistSq = distSq;
          const w = 1 / (distSq + 450);
          weightSum += w;
          tempSum += w * s.temp;
        }

        const idx = (gy * gw + gx) * 4;
        if (minDistSq > maxInfluenceSq || weightSum === 0) {
          data[idx + 3] = 0;
          continue;
        }

        const interpTemp = tempSum / weightSum;
        const [r, g, b] = getTempColorRgb(interpTemp);
        const edgeFade = Math.max(0, 1 - Math.sqrt(minDistSq) / maxInfluencePx);
        const alpha = Math.round(122 * Math.pow(edgeFade, 0.72));

        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = alpha;
      }
    }

    octx.putImageData(imgData, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(offscreen, 0, 0, width, height);
    ctx.restore();
  };

  // Initialize Leaflet Map + Custom Weather Overlay Pane once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const esriDarkGroup = L.layerGroup([
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
          maxZoom: 16,
        }
      ),
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 16,
        }
      ),
    ]);

    const esriTopo = L.layerGroup([
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri &mdash; Esri, USGS, NOAA',
          maxZoom: 18,
        }
      ),
    ]);

    const esriSatellite = L.layerGroup([
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
          maxZoom: 18,
        }
      ),
    ]);

    const map = L.map(containerRef.current, {
      center: [16.2, 106.5],
      zoom: 6,
      zoomControl: true,
      layers: [esriDarkGroup],
    });

    // Dedicated Leaflet pane at zIndex 350 sits ABOVE tile-pane (200) and BELOW marker-pane (600) & popup-pane (700)
    const weatherPane = map.createPane('weatherOverlayPane');
    weatherPane.style.zIndex = '350';
    weatherPane.style.pointerEvents = 'none';

    const thermalCanvas = document.createElement('canvas');
    thermalCanvas.className = 'leaflet-zoom-hide';
    thermalCanvas.style.position = 'absolute';
    thermalCanvas.style.top = '0';
    thermalCanvas.style.left = '0';
    thermalCanvas.style.pointerEvents = 'none';
    weatherPane.appendChild(thermalCanvas);
    thermalCanvasRef.current = thermalCanvas;

    const windCanvas = document.createElement('canvas');
    windCanvas.className = 'leaflet-zoom-hide';
    windCanvas.style.position = 'absolute';
    windCanvas.style.top = '0';
    windCanvas.style.left = '0';
    windCanvas.style.pointerEvents = 'none';
    weatherPane.appendChild(windCanvas);
    windCanvasRef.current = windCanvas;

    L.control
      .layers(
        {
          'Bản đồ Tối (Command)': esriDarkGroup,
          'Địa hình & Sông ngòi': esriTopo,
          'Ảnh Vệ tinh': esriSatellite,
        },
        undefined,
        { position: 'topright' }
      )
      .addTo(map);

    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = layer;

    const syncHandler = () => redrawThermalAndProjection();
    const clearWindTrails = () => {
      const wc = windCanvasRef.current;
      if (!wc) return;
      const wctx = wc.getContext('2d');
      if (wctx) wctx.clearRect(0, 0, wc.width, wc.height);
    };

    map.on('move zoom zoomend viewreset resize', syncHandler);
    map.on('zoomend', clearWindTrails);

    redrawThermalAndProjection();

    return () => {
      map.off('move zoom zoomend viewreset resize', syncHandler);
      map.off('zoomend', clearWindTrails);
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      thermalCanvasRef.current = null;
      windCanvasRef.current = null;
    };
  }, []);

  // Re-sync thermal layer whenever station telemetry or toggle changes
  useEffect(() => {
    redrawThermalAndProjection();
  }, [stations, showThermal]);

  // Animated Wind Particle Flow Canvas inside weatherOverlayPane
  useEffect(() => {
    const canvas = windCanvasRef.current;
    const map = mapRef.current;
    if (!canvas || !map) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!showWindFlow) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    interface WindParticle {
      x: number;
      y: number;
      age: number;
      maxAge: number;
    }

    const PARTICLE_COUNT = 165;
    const initSize = map.getSize();
    const particles: WindParticle[] = Array.from({ length: PARTICLE_COUNT }, () => ({
      x: Math.random() * (initSize.x || 700),
      y: Math.random() * (initSize.y || 520),
      age: Math.floor(Math.random() * 55),
      maxAge: 50 + Math.floor(Math.random() * 55),
    }));

    let animId = 0;

    const step = () => {
      const currentMap = mapRef.current;
      if (!currentMap) return;

      const size = currentMap.getSize();
      const w = size.x;
      const h = size.y;

      if (w > 0 && h > 0) {
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }

        // Gradually fade previous particle trails for smooth streamline effect
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'source-over';

        const proj = projectedRef.current;
        if (proj.length > 0) {
          for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            if (p.age >= p.maxAge || p.x < 0 || p.x > w || p.y < 0 || p.y > h) {
              const anchor = proj[Math.floor(Math.random() * proj.length)];
              p.x = anchor.x + (Math.random() - 0.5) * 260;
              p.y = anchor.y + (Math.random() - 0.5) * 260;
              p.age = 0;
              p.maxAge = 50 + Math.floor(Math.random() * 55);
            }

            let wSum = 0;
            let vxSum = 0;
            let vySum = 0;
            let speedSum = 0;
            let minDistSq = Infinity;

            for (let j = 0; j < proj.length; j++) {
              const s = proj[j];
              const dx = p.x - s.x;
              const dy = p.y - s.y;
              const dSq = dx * dx + dy * dy;
              if (dSq < minDistSq) minDistSq = dSq;
              const wt = 1 / (dSq + 900);
              wSum += wt;
              vxSum += wt * Math.cos(s.windAngleRad) * s.windSpeed;
              vySum += wt * Math.sin(s.windAngleRad) * s.windSpeed;
              speedSum += wt * s.windSpeed;
            }

            const avgSpeed = speedSum / wSum;
            const vx = (vxSum / wSum) * 0.085;
            const vy = (vySum / wSum) * 0.085;

            const nx = p.x + vx;
            const ny = p.y + vy;

            const alpha = minDistSq < 115000 ? 0.85 : 0.34;
            ctx.strokeStyle =
              avgSpeed >= 50
                ? `rgba(251, 191, 36, ${alpha})`
                : avgSpeed >= 26
                ? `rgba(103, 232, 249, ${alpha})`
                : `rgba(226, 232, 240, ${alpha * 0.85})`;
            ctx.lineWidth = avgSpeed >= 45 ? 2.1 : 1.45;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(nx, ny);
            ctx.stroke();

            p.x = nx;
            p.y = ny;
            p.age++;
          }
        }
      }

      animId = requestAnimationFrame(step);
    };

    animId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animId);
  }, [showWindFlow]);

  // Render Station Markers + Collision-Free Live °C and Wind Direction/Speed Badges
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;

    layer.clearLayers();

    stations.forEach((st) => {
      const isSelected = st.id === selectedStationId;
      const color =
        st.status === 'Critical'
          ? '#ef4444'
          : st.status === 'Warning'
          ? '#f59e0b'
          : st.status === 'Offline'
          ? '#64748b'
          : '#10b981';

      const statusLabel =
        st.status === 'Critical'
          ? 'Vượt ngưỡng (Nguy hiểm)'
          : st.status === 'Warning'
          ? 'Cảnh báo sớm'
          : st.status === 'Offline'
          ? 'Mất kết nối'
          : 'An toàn';

      const tempVal = st.lastTemperatureCelsius ?? 26.5;
      const windVal = st.lastWindSpeedKmh ?? 12.0;
      const rainVal = st.lastRainfallMmPerHour ?? 0;
      const windDeg = Math.round((computeWindAngleRad(st, stations) * 180) / Math.PI + 90);
      const tempColor = getTempBadgeHex(tempVal);

      const dotSize = isSelected ? 20 : 15;
      const dotHalf = dotSize / 2;
      const pulseClass = st.status === 'Critical' ? 'marker-critical-pulse' : '';
      const ringBorder = isSelected ? '3px solid #38bdf8' : '2px solid #ffffff';
      const placeLeft = LEFT_LABEL_STATIONS.has(st.stationCode);
      const pillPosStyle = placeLeft
        ? `right:${dotHalf + 6}px;top:0;transform:translateY(-50%);`
        : `left:${dotHalf + 6}px;top:0;transform:translateY(-50%);`;

      const labelHtml = showLabels
        ? `<div style="
            position:absolute;
            ${pillPosStyle}
            display:flex;
            align-items:center;
            gap:5px;
            padding:2px 7px;
            border-radius:9999px;
            background:rgba(2, 6, 23, 0.9);
            border:1px solid ${isSelected ? '#38bdf8' : 'rgba(51,65,85,0.95)'};
            box-shadow:0 2px 8px rgba(0,0,0,0.5);
            white-space:nowrap;
            font-size:10.5px;
            font-weight:700;
            color:#f8fafc;
            pointer-events:auto;
          ">
            <span style="color:${tempColor}">${tempVal.toFixed(1)}°C</span>
            <span style="color:#475569">•</span>
            <span style="display:inline-flex;align-items:center;gap:2px;color:#7dd3fc;">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" style="transform:rotate(${windDeg}deg);">
                <path d="M12 2L19 21L12 17L5 21L12 2Z"/>
              </svg>
              ${windVal.toFixed(0)}<span style="font-weight:500;font-size:9px;opacity:0.8">km/h</span>
            </span>
          </div>`
        : '';

      const icon = L.divIcon({
        className: 'custom-station-marker',
        html: `<div style="position:relative;width:0;height:0;">
          <div class="${pulseClass}" style="
            position:absolute;
            left:-${dotHalf}px;
            top:-${dotHalf}px;
            width:${dotSize}px;
            height:${dotSize}px;
            border-radius:9999px;
            background:${color};
            border:${ringBorder};
            box-shadow:0 0 12px ${color}aa;
          "></div>
          ${labelHtml}
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([st.latitude, st.longitude], { icon });

      const probPct = ((st.lastMlFloodProbability ?? 0) * 100).toFixed(1);
      const popupHtml = `
        <div style="min-width:235px;font-size:12px;line-height:1.5;">
          <div style="font-weight:700;font-size:13px;color:#fff;margin-bottom:2px;">${st.name}</div>
          <div style="color:#94a3b8;margin-bottom:6px;">${st.stationCode} • ${st.riverBasin}</div>
          <div style="display:inline-block;padding:2px 8px;border-radius:999px;background:${color}30;color:${color};font-weight:600;margin-bottom:8px;">
            ${statusLabel}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;border-top:1px solid #1e293b;padding-top:6px;">
            <div>Nhiệt độ: <b style="color:${tempColor}">${tempVal.toFixed(1)}°C</b></div>
            <div>Tốc độ gió: <b style="color:#7dd3fc">${windVal.toFixed(1)} km/h</b></div>
            <div>Mực nước: <b style="color:#38bdf8">${(st.lastWaterLevelMeters ?? 0).toFixed(2)}m</b></div>
            <div>Ngưỡng Đỏ: <b>${st.dangerWaterLevelMeters.toFixed(1)}m</b></div>
            <div>Lượng mưa: <b style="color:#60a5fa">${rainVal.toFixed(1)} mm/h</b></div>
            <div>ML Risk: <b style="color:${Number(probPct) >= 55 ? '#f87171' : '#34d399'}">${probPct}%</b></div>
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml);
      marker.on('click', () => onSelectStation(st.id));
      marker.addTo(layer);
    });
  }, [stations, selectedStationId, onSelectStation, showLabels]);

  return (
    <div
      ref={wrapperRef}
      className="relative z-0 h-[520px] w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-900"
    >
      <div ref={containerRef} className="h-full w-full" />

      {/* Interactive Weather Layer Switcher */}
      <div className="absolute left-14 top-2.5 z-[1005] flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-700/90 bg-slate-950/90 p-1.5 text-[11px] backdrop-blur">
        <button
          type="button"
          onClick={() => setShowThermal((v) => !v)}
          className={`flex items-center gap-1 rounded px-2.5 py-1 font-semibold transition ${
            showThermal
              ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
              : 'text-slate-400 hover:text-white border border-transparent'
          }`}
        >
          <Flame className="h-3.5 w-3.5" /> Bản đồ Nhiệt độ
        </button>

        <button
          type="button"
          onClick={() => setShowWindFlow((v) => !v)}
          className={`flex items-center gap-1 rounded px-2.5 py-1 font-semibold transition ${
            showWindFlow
              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
              : 'text-slate-400 hover:text-white border border-transparent'
          }`}
        >
          <Wind className="h-3.5 w-3.5" /> Luồng Gió động
        </button>

        <button
          type="button"
          onClick={() => setShowLabels((v) => !v)}
          className={`flex items-center gap-1 rounded px-2.5 py-1 font-semibold transition ${
            showLabels
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'text-slate-400 hover:text-white border border-transparent'
          }`}
        >
          <Tag className="h-3.5 w-3.5" /> Nhãn °C & Gió
        </button>
      </div>

      {/* Bottom Legend: Status + Thermal Gradient + Wind Indicator */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[1005] flex flex-wrap items-center gap-3 rounded-lg border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-[11px] backdrop-blur">
        <div className="flex items-center gap-2.5">
          <span className="flex items-center gap-1 text-emerald-400">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> An toàn
          </span>
          <span className="flex items-center gap-1 text-amber-400">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Cảnh báo
          </span>
          <span className="flex items-center gap-1 text-rose-400">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Nguy hiểm
          </span>
        </div>

        <span className="hidden h-3.5 w-px bg-slate-700 sm:inline-block" />

        <div className="flex items-center gap-1.5 text-slate-300">
          <span>Nhiệt độ:</span>
          <span className="text-blue-400">18°</span>
          <div
            className="h-2 w-20 rounded-full"
            style={{
              background: 'linear-gradient(90deg, #2563eb, #06b6d4, #10b981, #eab308, #f97316, #ef4444)',
            }}
          />
          <span className="text-rose-400">39°C+</span>
        </div>

        <span className="hidden h-3.5 w-px bg-slate-700 sm:inline-block" />

        <div className="flex items-center gap-1 text-cyan-300">
          <Navigation className="h-3 w-3" /> Hướng & Tốc độ gió (km/h)
        </div>
      </div>
    </div>
  );
}
