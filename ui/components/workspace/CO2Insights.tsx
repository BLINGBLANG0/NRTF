"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Leaf, Activity } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

interface Co2Estimate {
  record_id: string;
  date: string;
  scope: string;
  co2_kg: number;
  quantity_kwh?: number | null;
  energy_type?: string;
}

interface Co2Response {
  count: number;
  total_co2_kg: number;
  estimates: Co2Estimate[];
}

function parseDate(value: string): Date | null {
  if (!value) return null;
  if (value.length === 7) {
    const d = new Date(`${value}-01T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDateLabel(value: string): string {
  if (!value) return "n/a";
  if (value.length >= 7) return value.slice(0, 7);
  return value;
}

function formatAxisValue(value: number): string {
  if (!Number.isFinite(value)) return "0";
  if (Math.abs(value) >= 1000) {
    const rounded = value / 1000;
    const digits = Math.abs(rounded) >= 10 ? 0 : 1;
    return `${rounded.toFixed(digits)}k`;
  }
  return value.toFixed(0);
}

function ChartFrame({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-gray-800 bg-gray-900/60 p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-green-100">{title}</h3>
          {subtitle && <p className="text-xs text-gray-500">{subtitle}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}

function LineChart({
  data,
  height = 260,
}: {
  data: { date: string; value: number }[];
  height?: number;
}) {
  if (data.length < 2) {
    return <p className="text-xs text-gray-500">Not enough data to chart.</p>;
  }

  const width = 840;
  const padding = { left: 52, right: 20, top: 16, bottom: 36 };
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;

  const values = data.map((d) => d.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const points = data.map((d, i) => {
    const x = padding.left + (i / (data.length - 1)) * innerW;
    const y = padding.top + (1 - (d.value - min) / range) * innerH;
    return { x, y, label: d.date, value: d.value };
  });

  const yTicks = Array.from({ length: 5 }, (_, i) => min + (range * i) / 4);
  const midIndex = Math.floor((data.length - 1) / 2);

  const path = points.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
      <rect x="0" y="0" width={width} height={height} fill="transparent" />
      {yTicks.map((tick, i) => {
        const y = padding.top + (1 - (tick - min) / range) * innerH;
        return (
          <g key={`ygrid-${i}`}>
            <line
              x1={padding.left}
              y1={y}
              x2={width - padding.right}
              y2={y}
              stroke="#111827"
              strokeDasharray="4 4"
            />
            <text x={padding.left - 10} y={y + 3} fill="#6b7280" fontSize={10} textAnchor="end">
              {formatAxisValue(tick)} kg
            </text>
          </g>
        );
      })}
      <line x1={padding.left} y1={padding.top} x2={padding.left} y2={height - padding.bottom} stroke="#1f2937" />
      <line x1={padding.left} y1={height - padding.bottom} x2={width - padding.right} y2={height - padding.bottom} stroke="#1f2937" />

      <polyline
        points={path}
        fill="none"
        stroke="#22c55e"
        strokeWidth={2.2}
      />

      {points.map((p, idx) => (
        <g key={`${p.x}-${idx}`}>
          <circle cx={p.x} cy={p.y} r={4} fill="#22c55e" stroke="#052e16" strokeWidth={1} />
          <title>{`${p.label}: ${p.value.toFixed(1)} kg`}</title>
        </g>
      ))}

      <text x={padding.left} y={height - 10} fill="#6b7280" fontSize={10}>
        {formatDateLabel(data[0].date)}
      </text>
      {data.length > 2 && (
        <text x={points[midIndex].x - 16} y={height - 10} fill="#6b7280" fontSize={10}>
          {formatDateLabel(data[midIndex].date)}
        </text>
      )}
      <text x={width - padding.right - 56} y={height - 10} fill="#6b7280" fontSize={10}>
        {formatDateLabel(data[data.length - 1].date)}
      </text>

      <text
        x={14}
        y={padding.top + innerH / 2}
        fill="#6b7280"
        fontSize={10}
        textAnchor="middle"
        transform={`rotate(-90 14 ${padding.top + innerH / 2})`}
      >
        kg CO2
      </text>
      <text x={width - padding.right} y={height - 6} fill="#6b7280" fontSize={10} textAnchor="end">
        Mois
      </text>
    </svg>
  );
}

function ScatterChart({
  data,
  height = 260,
}: {
  data: { x: number; y: number }[];
  height?: number;
}) {
  if (data.length < 2) {
    return <p className="text-xs text-gray-500">Not enough data to chart.</p>;
  }

  const width = 840;
  const padding = { left: 62, right: 24, top: 16, bottom: 40 };
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;

  const xs = data.map((d) => d.x);
  const ys = data.map((d) => d.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const rangeX = maxX - minX || 1;
  const rangeY = maxY - minY || 1;

  const points = data.map((d) => {
    const x = padding.left + ((d.x - minX) / rangeX) * innerW;
    const y = padding.top + (1 - (d.y - minY) / rangeY) * innerH;
    return { x, y, xVal: d.x, yVal: d.y };
  });

  const yTicks = Array.from({ length: 5 }, (_, i) => minY + (rangeY * i) / 4);
  const xTicks = Array.from({ length: 5 }, (_, i) => minX + (rangeX * i) / 4);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
      <rect x="0" y="0" width={width} height={height} fill="transparent" />
      {yTicks.map((tick, i) => {
        const y = padding.top + (1 - (tick - minY) / rangeY) * innerH;
        return (
          <g key={`ys-${i}`}>
            <line
              x1={padding.left}
              y1={y}
              x2={width - padding.right}
              y2={y}
              stroke="#111827"
              strokeDasharray="4 4"
            />
            <text x={padding.left - 10} y={y + 3} fill="#6b7280" fontSize={10} textAnchor="end">
              {formatAxisValue(tick)} kg
            </text>
          </g>
        );
      })}
      {xTicks.map((tick, i) => {
        const x = padding.left + ((tick - minX) / rangeX) * innerW;
        return (
          <g key={`xs-${i}`}>
            <line
              x1={x}
              y1={padding.top}
              x2={x}
              y2={height - padding.bottom}
              stroke="#111827"
              strokeDasharray="4 4"
            />
            <text x={x} y={height - padding.bottom + 16} fill="#6b7280" fontSize={10} textAnchor="middle">
              {formatAxisValue(tick)}
            </text>
          </g>
        );
      })}
      <line x1={padding.left} y1={padding.top} x2={padding.left} y2={height - padding.bottom} stroke="#1f2937" />
      <line x1={padding.left} y1={height - padding.bottom} x2={width - padding.right} y2={height - padding.bottom} stroke="#1f2937" />

      {points.map((p, idx) => (
        <g key={`${p.x}-${idx}`}>
          <circle cx={p.x} cy={p.y} r={4} fill="#38bdf8" opacity={0.8} stroke="#0f172a" strokeWidth={1} />
          <title>{`${p.xVal.toFixed(1)} kWh -> ${p.yVal.toFixed(1)} kg`}</title>
        </g>
      ))}

      <text
        x={16}
        y={padding.top + innerH / 2}
        fill="#6b7280"
        fontSize={10}
        textAnchor="middle"
        transform={`rotate(-90 16 ${padding.top + innerH / 2})`}
      >
        kg CO2
      </text>
      <text x={width - padding.right} y={height - 6} fill="#6b7280" fontSize={10} textAnchor="end">
        kWh
      </text>
    </svg>
  );
}

export function CO2InsightsPanel() {
  const [data, setData] = useState<Co2Estimate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`${API_BASE}/co2`, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = (await res.json()) as Co2Response;
        setData(payload.estimates ?? []);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setError((err as Error).message);
        }
      } finally {
        setLoading(false);
      }
    }

    load();
    return () => controller.abort();
  }, []);

  const series = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const row of data) {
      if (typeof row.co2_kg !== "number" || !row.date) continue;
      const key = row.date.slice(0, 7);
      byDate.set(key, (byDate.get(key) ?? 0) + row.co2_kg);
    }
    const items = Array.from(byDate.entries()).map(([date, value]) => ({ date, value }));
    items.sort((a, b) => {
      const da = parseDate(a.date)?.getTime() ?? 0;
      const db = parseDate(b.date)?.getTime() ?? 0;
      return da - db;
    });
    return items;
  }, [data]);

  const scatter = useMemo(() => {
    return data
      .filter((row) => typeof row.quantity_kwh === "number" && typeof row.co2_kg === "number")
      .map((row) => ({ x: row.quantity_kwh as number, y: row.co2_kg }));
  }, [data]);

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-gray-800 bg-gray-900/80 px-6 py-4 backdrop-blur">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-green-100">CO₂ Analytics</h2>
            <p className="text-xs text-gray-400">Time-series + energy correlation</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-gray-400">
            <Leaf className="h-4 w-4 text-green-400" />
            {loading ? "Loading" : `${data.length} points`}
          </div>
        </div>
      </div>

      <ScrollArea className="flex-1">
        <div className="space-y-6 p-6">
          {error && (
            <div className="rounded-xl border border-red-900/50 bg-red-950/20 px-4 py-3 text-sm text-red-300">
              <p className="font-semibold">API error</p>
              <p className="text-xs text-red-300/80">{error}</p>
              <p className="mt-2 text-xs text-red-200/80">
                Start the backend at <span className="font-mono">{API_BASE}</span> or set
                <span className="font-mono"> NEXT_PUBLIC_API_URL</span>.
              </p>
            </div>
          )}

          {!error && loading && (
            <div className="rounded-xl border border-gray-800 bg-gray-900/60 px-4 py-3 text-sm text-gray-400">
              Loading CO₂ data...
            </div>
          )}

          {!loading && !error && data.length === 0 && (
            <div className="rounded-xl border border-gray-800 bg-gray-900/60 px-4 py-3 text-sm text-gray-400">
              No CO₂ estimates yet. Run the pipeline and refresh.
            </div>
          )}

          {!loading && !error && data.length > 0 && (
            <>
              <ChartFrame title="CO₂ time-series (monthly)" subtitle="Sum of CO₂ across scopes">
                <LineChart data={series} />
              </ChartFrame>

              <ChartFrame title="Energy vs CO₂ scatter" subtitle="kWh vs kg CO₂ per estimate">
                <ScatterChart data={scatter} />
              </ChartFrame>
            </>
          )}

          <div className="rounded-xl border border-gray-800 bg-gray-900/60 px-4 py-3 text-xs text-gray-500">
            <div className="flex items-center gap-2">
              <Activity className="h-3.5 w-3.5 text-cyan-400" />
              <span>Powered by GET /co2 (FastAPI)</span>
            </div>
          </div>
        </div>
      </ScrollArea>
    </div>
  );
}
