import { describe, it, expect, vi, afterEach } from 'vitest';

const shared = vi.hoisted(() => ({ kv: null as any }));
vi.mock('../server/kvStore', async () => {
  const actual = await vi.importActual<typeof import('../server/kvStore')>('../server/kvStore');
  shared.kv ??= actual.memoryStore();
  return { ...actual, kv: shared.kv };
});

async function store() {
  return (await import('../server/kvStore')).kv;
}

async function coldStart() {
  vi.resetModules();
  return import('../server/fleetStore');
}

const OLD_FLEETS = 'fleetdiag_fleets_v1';
const fleet = (id: string, name: string, status = 'active') => ({
  id,
  name,
  status,
  isDemo: false,
  createdAt: `2026-01-0${id.slice(-1)}T00:00:00.000Z`,
});

afterEach(() => vi.restoreAllMocks());

describe('fleets written to the old list after migration', () => {
  it('a cold start copies fleets missing from v2, and never overwrites an existing record', async () => {
    await (await store()).set(OLD_FLEETS, [fleet('flt_c0ld01', 'First Co', 'suspended')]);
    const first = await coldStart();
    expect((await first.getFleets()).map((f) => f.id)).toEqual(['flt_demo', 'flt_c0ld01']);
    await first.setFleetStatus('flt_c0ld01', 'active');

    await (await store()).set(OLD_FLEETS, [fleet('flt_c0ld01', 'First Co', 'suspended'), fleet('flt_c0ld02', 'Second Co')]);
    expect((await first.getFleets()).map((f) => f.id)).toEqual(['flt_demo', 'flt_c0ld01']);

    const second = await coldStart();
    expect((await second.getFleets()).map((f) => f.id)).toEqual(['flt_demo', 'flt_c0ld01', 'flt_c0ld02']);
    expect((await second.getFleet('flt_c0ld02'))?.name).toBe('Second Co');
    expect((await second.getFleet('flt_c0ld01'))?.status).toBe('active');
    expect(await (await store()).get(OLD_FLEETS)).toHaveLength(2);
  });

  it('a corrupt old list after migration is logged, not fatal', async () => {
    await (await store()).set(OLD_FLEETS, { corrupt: true });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const third = await coldStart();
    expect((await third.getFleets()).map((f) => f.id)).toContain('flt_c0ld02');
    expect(warn.mock.calls.some(([m]) => String(m).includes('fleetdiag_fleets_v1'))).toBe(true);
  });

  it('a re-check that throws is logged once, and fleets and sign-in keep working', async () => {
    const kv = await store();
    const realGet = kv.get.bind(kv);
    let oldListReads = 0;
    vi.spyOn(kv, 'get').mockImplementation(((key: string) => {
      if (key !== OLD_FLEETS) return realGet(key);
      oldListReads += 1;
      return Promise.reject(new Error('WRONGTYPE Operation against a key'));
    }) as typeof kv.get);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.resetModules();
    const fleets = await import('../server/fleetStore');
    const app = (await import('../server')).default;
    const request = (await import('supertest')).default;

    expect((await fleets.getFleet('flt_c0ld02'))?.name).toBe('Second Co');
    expect((await fleets.getFleet('flt_demo'))?.isDemo).toBe(true);
    const signIn = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '10.12.0.1')
      .send({ identifier: 'director', password: 'Test-director-1' });
    expect(signIn.status).toBe(200);
    await fleets.getFleets();
    expect(oldListReads).toBe(1);
    expect(warn.mock.calls.some(([m]) => String(m).includes('may be missing'))).toBe(true);
  });
});
