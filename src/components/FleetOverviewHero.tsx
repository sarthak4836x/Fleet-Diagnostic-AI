import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Truck } from 'lucide-react';
import type { FleetVehicle } from '../types';
import { TATA_MOTORS_BSVI_DTC_LIST } from '../data/tataMotorsDtcData';
import { DTC_DATABASE } from '../data/fleetData';

export type FleetTone = 'normal' | 'warning' | 'critical';

const TONE_LABEL: Record<FleetTone, string> = { normal: 'Normal', warning: 'Warning', critical: 'Critical' };
const TONE_ORDER: Record<FleetTone, number> = { critical: 0, warning: 1, normal: 2 };

/** One status for a vehicle: its recorded status, or (when it has none) warning if it reports any fault code. */
export function vehicleTone(v: Pick<FleetVehicle, 'status' | 'telemetry'>): FleetTone {
  const s = v.status;
  if (s === 'CRITICAL' || s === 'CRITICAL_STOP') return 'critical';
  if (s === 'WARNING') return 'warning';
  if (s === 'NORMAL' || s === 'HEALTHY') return 'normal';
  return (v.telemetry?.active_dtc_codes?.length ?? 0) > 0 ? 'warning' : 'normal';
}

const DTC_TITLES = new Map<string, string>();
for (const d of TATA_MOTORS_BSVI_DTC_LIST) {
  if (!DTC_TITLES.has(d.code)) DTC_TITLES.set(d.code, d.title);
  if (!DTC_TITLES.has(d.baseCode)) DTC_TITLES.set(d.baseCode, d.title);
}
/** The catalogue title for a fault code, matching "P0192-00" or the bare "P0192". */
export function dtcTitle(code: string): string {
  const base = code.split('-')[0];
  return DTC_TITLES.get(code) ?? DTC_TITLES.get(base) ?? DTC_DATABASE[code]?.title ?? DTC_DATABASE[base]?.title ?? 'Not in the fault code library';
}

interface Props {
  vehicles: FleetVehicle[];
  selectedVehicleId: string;
  onSelectVehicle: (vehicleId: string) => void;
  onViewAll: () => void;
}

const RING_R = 58;
const RING_C = 2 * Math.PI * RING_R;
const RING_GAP = 6;
const TILE_LIMIT = 6;
const FAULT_LIMIT = 6;

export default function FleetOverviewHero({ vehicles, selectedVehicleId, onSelectVehicle, onViewAll }: Props) {
  const [showAllFaults, setShowAllFaults] = useState(false);

  const counts = useMemo(() => {
    const c: Record<FleetTone, number> = { normal: 0, warning: 0, critical: 0 };
    for (const v of vehicles) c[vehicleTone(v)]++;
    return c;
  }, [vehicles]);

  const tiles = useMemo(
    () =>
      [...vehicles]
        .sort((a, b) => TONE_ORDER[vehicleTone(a)] - TONE_ORDER[vehicleTone(b)])
        .slice(0, TILE_LIMIT),
    [vehicles]
  );

  const faults = useMemo(
    () =>
      vehicles
        .flatMap((v) =>
          (v.telemetry?.active_dtc_codes ?? []).map((code) => ({
            key: `${v.vehicle_id}-${code}`,
            vehicleId: v.vehicle_id,
            driver: v.driver_name || v.driver,
            code,
            title: dtcTitle(code),
            coolant: v.telemetry?.coolant_temp_c,
            soot: v.telemetry?.soot_level_g,
            tone: vehicleTone(v),
          }))
        )
        .sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone]),
    [vehicles]
  );

  const total = vehicles.length;
  // Ring segments in the order critical → warning → normal, each with a small gap.
  let offset = 0;
  const segments = (['critical', 'warning', 'normal'] as FleetTone[])
    .filter((t) => counts[t] > 0)
    .map((tone) => {
      const share = total ? counts[tone] / total : 0;
      const len = Math.max(0, share * RING_C - (counts[tone] === total ? 0 : RING_GAP));
      const seg = { tone, len, offset };
      offset += share * RING_C;
      return seg;
    });

  const shownFaults = showAllFaults ? faults : faults.slice(0, FAULT_LIMIT);

  return (
    <section aria-labelledby="fleet-overview-h" className="flex flex-col gap-5 pt-2 sm:pt-4">
      <div className="flex flex-col gap-1">
        <p className="text-[13px] font-medium text-slate-400">
          {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
        </p>
        <h1 id="fleet-overview-h" className="text-[30px] sm:text-[38px] leading-tight font-bold tracking-tight text-white">
          Fleet Overview
        </h1>
        <p className="text-[14px] sm:text-[15px] text-slate-400">
          Live engine and emissions health for {total} {total === 1 ? 'vehicle' : 'vehicles'}.
        </p>
      </div>

      <div className="flex flex-wrap gap-5 items-stretch">
        {/* Fleet health ring */}
        <div className="glass-card flex-[1_1_300px] p-6 flex flex-col gap-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[19px] font-semibold text-white">Fleet health</h2>
              <p className="mt-1 text-[13px] text-slate-400">Status of every vehicle right now</p>
            </div>
            <span className="status-pill" data-tone="normal">Live</span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <div className="relative w-[150px] h-[150px] shrink-0">
              <svg
                role="img"
                aria-label={`${counts.normal} normal, ${counts.warning} warning, ${counts.critical} critical out of ${total} vehicles`}
                width="150"
                height="150"
                viewBox="0 0 150 150"
              >
                <circle cx="75" cy="75" r={RING_R} fill="none" className="ring-track" strokeWidth="16" />
                {segments.map((s) => (
                  <circle
                    key={s.tone}
                    cx="75"
                    cy="75"
                    r={RING_R}
                    fill="none"
                    className="ring-seg"
                    data-tone={s.tone}
                    strokeWidth="16"
                    strokeLinecap="round"
                    strokeDasharray={`${s.len} ${RING_C - s.len}`}
                    strokeDashoffset={-s.offset}
                    transform="rotate(-90 75 75)"
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[34px] font-bold tracking-tight text-white tabular-nums">{total}</span>
                <span className="text-[12px] text-slate-400">{total === 1 ? 'vehicle' : 'vehicles'}</span>
              </div>
            </div>
            <ul className="flex-[1_1_140px] flex flex-col gap-3 text-[14px]">
              {(['normal', 'warning', 'critical'] as FleetTone[]).map((t) => (
                <li key={t} className="flex items-center gap-2.5">
                  <span className="status-dot" data-tone={t} aria-hidden="true" />
                  <span className="flex-1 text-slate-200">{TONE_LABEL[t]}</span>
                  <strong className="font-semibold text-white tabular-nums">{counts[t]}</strong>
                </li>
              ))}
              <li className="flex items-center gap-2.5 border-t border-slate-800 pt-3 text-slate-400">
                <span className="flex-1">Active fault codes</span>
                <strong className="font-semibold text-white tabular-nums">{faults.length}</strong>
              </li>
            </ul>
          </div>
          <a href="#active-faults" className="glass-link mt-auto">
            See active faults
            <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
          </a>
        </div>

        {/* Vehicle tiles */}
        <div className="flex-[999_1_520px] min-w-0 flex flex-col gap-3.5">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[19px] font-semibold text-white">Vehicles</h2>
            <button type="button" onClick={onViewAll} className="accent-link text-[14px] font-medium hover:underline">
              View all {total}
            </button>
          </div>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3.5">
            {tiles.map((v) => {
              const tone = vehicleTone(v);
              const n = v.telemetry?.active_dtc_codes?.length ?? 0;
              const selected = v.vehicle_id === selectedVehicleId;
              return (
                <li key={v.vehicle_id}>
                  <button
                    type="button"
                    onClick={() => onSelectVehicle(v.vehicle_id)}
                    aria-pressed={selected}
                    className="glass-card glass-tile w-full h-full text-left p-4 flex flex-col gap-3"
                  >
                    <span className="flex items-center justify-between">
                      <span className="tile-icon" data-tone={tone} aria-hidden="true">
                        <Truck className="w-5 h-5" />
                      </span>
                      <span className="status-pill" data-tone={tone}>{TONE_LABEL[tone]}</span>
                    </span>
                    <span className="flex flex-col gap-0.5 min-w-0">
                      <span className="text-[15px] font-semibold text-white truncate">{v.unit_name || v.make_model}</span>
                      <span className="text-[12px] text-slate-400 truncate">
                        {[v.vehicle_id, v.state].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="flex justify-between gap-2 text-[12px] text-slate-300">
                      <span className="truncate">{v.driver_name || v.driver}</span>
                      <span className="font-semibold shrink-0">{n === 0 ? 'No faults' : `${n} ${n === 1 ? 'fault' : 'faults'}`}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* Active faults */}
      <div id="active-faults" className="glass-card px-5 sm:px-6 py-5 flex flex-col gap-3.5 scroll-mt-24">
        <div>
          <h2 className="text-[19px] font-semibold text-white">Active faults</h2>
          <p className="mt-1 text-[13px] text-slate-400">
            {faults.length === 0
              ? 'No vehicle is reporting a fault code.'
              : `${shownFaults.length} of ${faults.length} fault codes, most severe first`}
          </p>
        </div>
        {faults.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-[14px]">
              <thead>
                <tr className="text-left text-[12px] text-slate-400">
                  <th scope="col" className="px-3 py-2.5 font-semibold">Vehicle</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">Code</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">What it means</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">Coolant</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">DPF soot</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">Severity</th>
                </tr>
              </thead>
              <tbody>
                {shownFaults.map((f) => (
                  <tr key={f.key} className="fault-row border-t border-slate-800">
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => onSelectVehicle(f.vehicleId)}
                        className="flex flex-col text-left gap-0.5"
                      >
                        <span className="font-semibold text-white">{f.vehicleId}</span>
                        <span className="text-[12px] text-slate-400">{f.driver}</span>
                      </button>
                    </td>
                    <td className="px-3 py-3">
                      <span className="code-chip">{f.code}</span>
                    </td>
                    <td className="px-3 py-3 text-slate-300">{f.title}</td>
                    <td className="px-3 py-3 tabular-nums text-slate-200">
                      {typeof f.coolant === 'number' ? `${f.coolant} °C` : '—'}
                    </td>
                    <td className="px-3 py-3 tabular-nums text-slate-200">
                      {typeof f.soot === 'number' ? `${f.soot} g` : '—'}
                    </td>
                    <td className="px-3 py-3">
                      <span className="status-pill" data-tone={f.tone}>{TONE_LABEL[f.tone]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {faults.length > FAULT_LIMIT && (
          <button
            type="button"
            onClick={() => setShowAllFaults((s) => !s)}
            className="accent-link self-start text-[14px] font-medium hover:underline"
          >
            {showAllFaults ? 'Show fewer' : `Show all ${faults.length}`}
          </button>
        )}
      </div>
    </section>
  );
}
