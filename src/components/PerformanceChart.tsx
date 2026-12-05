import { useState } from 'react';
import type { GeneratorMachineRecord } from '../types';
import { formatDateTime, formatNaira } from '../utils/format';

interface PerformanceChartProps {
  machines: GeneratorMachineRecord[];
  onBuyMachine: () => void;
}

export function PerformanceChart({ machines, onBuyMachine }: PerformanceChartProps) {
  const generatedMachines = machines
    .filter((m) => m.realizedPnl !== 0 || m.status === 'settled')
    .slice()
    .reverse();

  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (generatedMachines.length === 0) {
    return (
      <div className="border border-slate-200 bg-white rounded-xl p-6 flex flex-col justify-between min-h-[260px]">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Generator Output History</h3>
          <p className="text-sm text-slate-500 mt-1">
            Cumulative output across your 3-day &amp; 5-day generator machines and 24-hour intervals.
          </p>
        </div>
        <div className="my-6 py-8 border border-dashed border-slate-200 rounded-lg bg-slate-50/70 flex flex-col items-center justify-center text-center px-4">
          <p className="text-sm font-medium text-slate-800">No 24-hour generation intervals completed yet</p>
          <p className="text-xs text-slate-500 mt-1 max-w-md">
            Acquire your first generator machine starting from ₦5,000 via Paystack to activate daily power generation and unlock your ₦1,500 bonus.
          </p>
          <button
            type="button"
            onClick={onBuyMachine}
            className="mt-4 px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap"
          >
            Buy Generator Machine
          </button>
        </div>
      </div>
    );
  }

  let runningPnl = 0;
  const points = generatedMachines.map((m, idx) => {
    runningPnl = Math.round((runningPnl + m.realizedPnl) * 100) / 100;
    return {
      index: idx,
      machine: m,
      cumulativePnl: runningPnl,
    };
  });

  const values = points.map((p) => p.cumulativePnl);
  const minVal = Math.min(0, ...values);
  const maxVal = Math.max(0, ...values);
  const range = Math.max(100, maxVal - minVal);

  const width = 640;
  const height = 210;
  const padX = 24;
  const padY = 24;
  const chartW = width - padX * 2;
  const chartH = height - padY * 2;

  const getX = (i: number) =>
    points.length === 1 ? padX + chartW / 2 : padX + (i / (points.length - 1)) * chartW;
  const getY = (val: number) => padY + chartH - ((val - minVal) / range) * chartH;

  const zeroY = getY(0);
  const pathD = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(p.cumulativePnl).toFixed(1)}`)
    .join(' ');

  const activePoint = hoveredIndex !== null ? points[hoveredIndex] : points[points.length - 1];

  return (
    <div className="border border-slate-200 bg-white rounded-xl p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Cumulative Machine Output</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {generatedMachines.length} active or completed {generatedMachines.length === 1 ? 'machine' : 'machines'} · Hover a point to inspect
          </p>
        </div>
        <div className="text-left sm:text-right">
          <div
            className={`text-lg font-mono font-semibold tabular-nums ${
              activePoint.cumulativePnl >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatNaira(activePoint.cumulativePnl, true)}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {activePoint.machine.machineSize} · Day {activePoint.machine.daysCredited}/{activePoint.machine.totalDays} ·{' '}
            {formatDateTime(activePoint.machine.settledAt || activePoint.machine.startedAt)}
          </div>
        </div>
      </div>

      <div className="mt-4 w-full overflow-hidden">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-52 overflow-visible" role="img" aria-label="Cumulative machine output chart">
          <line
            x1={padX}
            y1={zeroY}
            x2={width - padX}
            y2={zeroY}
            stroke="#CBD5E1"
            strokeWidth="1"
            strokeDasharray="4 4"
          />

          <path
            d={pathD}
            fill="none"
            stroke={activePoint.cumulativePnl >= 0 ? '#065F46' : '#B91C1C'}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {points.map((p, i) => {
            const cx = getX(i);
            const cy = getY(p.cumulativePnl);
            const isSelected = activePoint.index === i;
            const isGain = p.machine.realizedPnl >= 0;
            return (
              <g key={p.machine.id}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSelected ? 6 : 4}
                  fill={isGain ? '#059669' : '#DC2626'}
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
                <circle
                  cx={cx}
                  cy={cy}
                  r={18}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIndex(i)}
                  onFocus={() => setHoveredIndex(i)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
