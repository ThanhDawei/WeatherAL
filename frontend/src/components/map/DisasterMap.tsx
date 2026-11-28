import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Layers, Minus, Plus } from 'lucide-react';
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

type HazardFilter = 'ALL' | 'CRITICAL' | 'WARNING';
type BasemapKey = 'dark' | 'topo' | 'satellite';

const LEFT_LABEL_STATIONS = new Set(['STN-LC-02', 'STN-HU-04', 'STN-DL-07']);

function getTempColorRgb(temp: number): [number, number, number] {
  const stops: { t: number; rgb: [number, number, number] }[] = [
    { t: 16, rgb: [59, 143, 255] },
    { t: 22, rgb: [45, 212, 191] },
    { t: 26, rgb: [90, 200, 144] },
    { t: 30, rgb: [246, 201, 69] },
    { t: 34, rgb: [245, 158, 66] },
    { t: 39, rgb: [244, 87, 63] },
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
  if (temp >= 35) return '#f4573f';
  if (temp >= 30) return '#f6c945';
  if (temp >= 23) return '#5ac890';
  return '#60a5fa';
}

function computeWindAngleRad(st: StationDto, allStations: StationDto[]): number {
  const stormCenter =
    allStations.find((s) => s.status === 'Critical') ??
    allStations.find((s) => s.status === 'Warning');

  if (stormCenter && stormCenter.id !== st.id) {
    const dx = stormCenter.longitude - st.longitude;
    const dy = -(stormCenter.latitude - st.latitude);
    const inward = Math.atan2(dy, dx);
    return inward - 0.58;
  }

  return -2.25 + (st.latitude - 16) * 0.06 + (st.longitude - 106) * 0.05;
}

export function DisasterMap({ stations, selectedStationId, onSelectStation }: DisasterMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const thermalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const windCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const basemapsRef = useRef<Record<BasemapKey, L.LayerGroup> | null>(null);
  const projectedRef = useRef<ProjectedStation[]>([]);
  const stationsRef = useRef<StationDto[]>(stations);
  stationsRef.current = stations;

  const [hazardFilter, setHazardFilter] = useState<HazardFilter>('ALL');
  const [layersOpen, setLayersOpen] = useState(false);
  const [basemap, setBasemap] = useState<BasemapKey>('dark');
  const [showThermal, setShowThermal] = useState(true);
  const [showWindFlow, setShowWindFlow] = useState(true);
  const [showLabels, setShowLabels] = useState(true);

  const showThermalRef = useRef(showThermal);
  showThermalRef.current = showThermal;

  const visibleStations = useMemo(() => {
    if (hazardFilter === 'CRITICAL') return stations.filter((s) => s.status === 'Critical');
    if (hazardFilter === 'WARNING') return stations.filter((s) => s.status === 'Warning' || s.status === 'Critical');
    return stations;
  }, [stations, hazardFilter]);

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

    if (windCanvas) L.DomUtil.setPosition(windCanvas, topLeftLayer);
    if (!thermalCanvas) return;
    L.DomUtil.setPosition(thermalCanvas, topLeftLayer);

    if (thermalCanvas.width !== width || thermalCanvas.height !== height) {
      thermalCanvas.width = width;
      thermalCanvas.height = height;
    }

    const ctx = thermalCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    if (!showThermalRef.current || projected.length === 0 || width <= 0 || height <= 0) return;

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
        const alpha = Math.round(112 * Math.pow(edgeFade, 0.72));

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

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const dark = L.layerGroup([
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        { attribution: 'Tiles &copy; Esri', maxZoom: 16 }
      ),
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 16 }
      ),
    ]);

    const topo = L.layerGroup([
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
        { attribution: 'Tiles &copy; Esri, USGS, NOAA', maxZoom: 18 }
      ),
    ]);

    const satellite = L.layerGroup([
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        { attribution: 'Tiles &copy; Esri, Maxar', maxZoom: 18 }
      ),
    ]);

    basemapsRef.current = { dark, topo, satellite };

    const map = L.map(containerRef.current, {
      center: [16.5, 106.5],
      zoom: 5.5,
      zoomSnap: 0.5,
      zoomDelta: 0.5,
      zoomControl: false,
      layers: [dark],
    });

    map.fitBounds(
      [
        [9.4, 102.6],
        [23.2, 110.4],
      ],
      { paddingTopLeft: [24, 84], paddingBottomRight: [24, 68] }
    );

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
      basemapsRef.current = null;
      thermalCanvasRef.current = null;
      windCanvasRef.current = null;
    };
  }, []);

  // Switch basemap cleanly from Layers popover
  useEffect(() => {
    const map = mapRef.current;
    const maps = basemapsRef.current;
    if (!map || !maps) return;

    (Object.keys(maps) as BasemapKey[]).forEach((k) => {
      if (k === basemap) {
        if (!map.hasLayer(maps[k])) maps[k].addTo(map);
      } else if (map.hasLayer(maps[k])) {
        map.removeLayer(maps[k]);
      }
    });
  }, [basemap]);

  useEffect(() => {
    redrawThermalAndProjection();
  }, [stations, showThermal]);

  // Animated Wind Particle Flow Canvas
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
                ? `rgba(245, 158, 66, ${alpha})`
                : avgSpeed >= 26
                ? `rgba(213, 243, 107, ${alpha})`
                : `rgba(226, 238, 234, ${alpha * 0.8})`;
            ctx.lineWidth = avgSpeed >= 45 ? 2.1 : 1.4;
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

  // Render Station Markers
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;

    layer.clearLayers();

    visibleStations.forEach((st) => {
      const isSelected = st.id === selectedStationId;
      const color =
        st.status === 'Critical'
          ? '#f4573f'
          : st.status === 'Warning'
          ? '#f59e42'
          : st.status === 'Offline'
          ? '#8a9793'
          : '#5ac890';

      const statusLabel =
        st.status === 'Critical'
          ? 'Nguy hiểm'
          : st.status === 'Warning'
          ? 'Cảnh báo'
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
      const ringBorder = isSelected ? '3px solid #d5f36b' : '2.5px solid #173e36';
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
            padding:2.5px 8px;
            border-radius:9999px;
            background:rgba(21, 60, 53, 0.92);
            border:1px solid ${isSelected ? '#d5f36b' : 'rgba(90, 134, 123, 0.7)'};
            box-shadow:0 3px 10px rgba(0,0,0,0.35);
            white-space:nowrap;
            font-size:10.5px;
            font-weight:600;
            color:#f4f7f5;
            pointer-events:auto;
          ">
            <span style="color:${tempColor}">${tempVal.toFixed(1)}°C</span>
            <span style="color:#6d8c84">·</span>
            <span style="display:inline-flex;align-items:center;gap:2px;color:#d5f36b;">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" style="transform:rotate(${windDeg}deg);">
                <path d="M12 2L19 21L12 17L5 21L12 2Z"/>
              </svg>
              ${windVal.toFixed(0)}<span style="font-weight:400;font-size:9px;opacity:0.85">km/h</span>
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
        <div style="min-width:225px;font-size:12px;line-height:1.5;color:#142622;">
          <div style="font-weight:600;font-size:13px;color:#142622;margin-bottom:2px;">${st.name}</div>
          <div style="color:#72817c;font-size:11px;margin-bottom:6px;">${st.stationCode} · ${st.riverBasin}</div>
          <div style="display:inline-block;padding:2px 8px;border-radius:999px;background:${color}22;color:${color};font-weight:600;font-size:11px;margin-bottom:8px;">
            ${statusLabel}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;border-top:1px solid #e8ecea;padding-top:6px;font-size:11.5px;">
            <div>Nhiệt độ: <b>${tempVal.toFixed(1)}°C</b></div>
            <div>Tốc độ gió: <b>${windVal.toFixed(1)} km/h</b></div>
            <div>Mực nước: <b style="color:#173e36">${(st.lastWaterLevelMeters ?? 0).toFixed(2)}m</b></div>
            <div>Ngưỡng Đỏ: <b>${st.dangerWaterLevelMeters.toFixed(1)}m</b></div>
            <div>Lượng mưa: <b style="color:#3b8fff">${rainVal.toFixed(1)} mm/h</b></div>
            <div>ML Risk: <b style="color:${Number(probPct) >= 55 ? '#f4573f' : '#2e685a'}">${probPct}%</b></div>
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml);
      marker.on('click', () => onSelectStation(st.id));
      marker.addTo(layer);
    });
  }, [visibleStations, stations, selectedStationId, onSelectStation, showLabels]);

  return (
    <div className="relative z-0 h-[520px] w-full overflow-hidden rounded-[20px] bg-[#153c35] shadow-sm">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top Overlay Header matching Figma Map Card */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-[1005] flex flex-wrap items-start justify-between gap-3 bg-gradient-to-b from-[#153c35]/95 via-[#153c35]/65 to-transparent p-5">
        <div className="pointer-events-auto">
          <p className="text-lg font-medium tracking-[-.02em] text-white">Bản đồ rủi ro Việt Nam</p>
          <p className="mt-0.5 text-xs text-[#a3b8b2]">
            {stations.length} trạm trọng điểm · Lớp nhiệt độ IDW &amp; luồng gió động
          </p>
        </div>

        <div className="pointer-events-auto flex gap-1.5">
          {(
            [
              { id: 'ALL', label: 'Tất cả' },
              { id: 'CRITICAL', label: 'Nguy hiểm' },
              { id: 'WARNING', label: 'Cảnh báo' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setHazardFilter(f.id)}
              className={`rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                hazardFilter === f.id
                  ? 'border-white bg-white text-[#173e36]'
                  : 'border-[#396056] bg-[#224c43]/85 text-[#b8c9c4] hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bottom-Left Compact Legend matching Figma */}
      <div className="pointer-events-none absolute bottom-4 left-4 z-[1005] flex flex-wrap items-center gap-3.5 rounded-xl border border-[#3a6058] bg-[#224c43]/95 px-3.5 py-2.5 text-[10.5px] text-[#b7c8c3] backdrop-blur-sm">
        <span className="flex items-center gap-1.5">
          <i className="h-2 w-2 rounded-full bg-[#f4573f]" /> Nguy hiểm
        </span>
        <span className="flex items-center gap-1.5">
          <i className="h-2 w-2 rounded-full bg-[#f59e42]" /> Cảnh báo
        </span>
        <span className="flex items-center gap-1.5">
          <i className="h-2 w-2 rounded-full bg-[#5ac890]" /> An toàn
        </span>
        <span className="hidden h-3 w-px bg-[#3a6058] sm:inline-block" />
        <div className="flex items-center gap-1.5">
          <span>18°</span>
          <div
            className="h-1.5 w-16 rounded-full"
            style={{
              background: 'linear-gradient(90deg, #3b8fff, #5ac890, #f6c945, #f59e42, #f4573f)',
            }}
          />
          <span>39°C+</span>
        </div>
      </div>

      {/* Bottom-Right Zoom + Figma Layers Popover */}
      <div className="absolute bottom-4 right-4 z-[1005] flex items-center gap-2">
        <div className="flex overflow-hidden rounded-lg bg-white text-[#173e36] shadow-lg">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            aria-label="Phóng to"
            className="grid h-9 w-8 place-items-center border-r border-[#e7ebe9] hover:bg-[#f4f7f5]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            aria-label="Thu nhỏ"
            className="grid h-9 w-8 place-items-center hover:bg-[#f4f7f5]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setLayersOpen((v) => !v)}
            className="flex h-9 items-center gap-2 rounded-lg bg-white px-3.5 text-xs font-medium text-[#173e36] shadow-lg transition-colors hover:bg-[#f4f7f5]"
          >
            <Layers className="h-4 w-4" /> Lớp bản đồ
          </button>

          {layersOpen && (
            <div className="absolute bottom-11 right-0 w-52 space-y-2.5 rounded-2xl border border-[#dce2df] bg-white p-3.5 text-xs text-[#142622] shadow-xl">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#72817c]">
                Hiển thị khí tượng
              </div>
              <label className="flex cursor-pointer items-center justify-between">
                <span>Bản đồ Nhiệt độ</span>
                <input
                  type="checkbox"
                  checked={showThermal}
                  onChange={(e) => setShowThermal(e.target.checked)}
                  className="accent-[#173e36]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between">
                <span>Luồng Gió động</span>
                <input
                  type="checkbox"
                  checked={showWindFlow}
                  onChange={(e) => setShowWindFlow(e.target.checked)}
                  className="accent-[#173e36]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between">
                <span>Nhãn °C &amp; Gió</span>
                <input
                  type="checkbox"
                  checked={showLabels}
                  onChange={(e) => setShowLabels(e.target.checked)}
                  className="accent-[#173e36]"
                />
              </label>

              <div className="border-t border-[#e8ecea] pt-2.5">
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#72817c]">
                  Nền bản đồ
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'dark', label: 'Tối' },
                      { id: 'topo', label: 'Địa hình' },
                      { id: 'satellite', label: 'Vệ tinh' },
                    ] as const
                  ).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBasemap(b.id)}
                      className={`rounded-lg py-1 text-[11px] font-medium transition-colors ${
                        basemap === b.id
                          ? 'bg-[#173e36] text-white'
                          : 'bg-[#f4f6f5] text-[#52645e] hover:bg-[#e7ecea]'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
