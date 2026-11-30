import { describe, expect, it } from 'vitest';
import { dtcTitle, vehicleTone } from '../src/components/FleetOverviewHero';

const telemetry = (codes: string[]) => ({ active_dtc_codes: codes } as any);

describe('fleet overview', () => {
  it('uses the recorded status when there is one', () => {
    expect(vehicleTone({ status: 'CRITICAL', telemetry: telemetry([]) })).toBe('critical');
    expect(vehicleTone({ status: 'CRITICAL_STOP', telemetry: telemetry([]) })).toBe('critical');
    expect(vehicleTone({ status: 'WARNING', telemetry: telemetry([]) })).toBe('warning');
    expect(vehicleTone({ status: 'HEALTHY', telemetry: telemetry(['P0118']) })).toBe('normal');
  });

  it('falls back to the fault codes when no status is recorded', () => {
    expect(vehicleTone({ status: undefined, telemetry: telemetry(['P2463']) })).toBe('warning');
    expect(vehicleTone({ status: undefined, telemetry: telemetry([]) })).toBe('normal');
    expect(vehicleTone({ status: undefined, telemetry: undefined as any })).toBe('normal');
  });

  it('finds a title for Tata codes with or without the suffix, and for general codes', () => {
    expect(dtcTitle('P0192-00')).toMatch(/Rail pressure/i);
    expect(dtcTitle('P0192')).toMatch(/Rail pressure/i);
    expect(dtcTitle('P2202')).toMatch(/NOx Sensor/i);
    expect(dtcTitle('X9999')).toBe('Not in the fault code library');
  });
});
