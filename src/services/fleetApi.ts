import { DiagnosticResult, Fleet, FleetVehicle } from '../types';

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export const FLEET_REFUSED_CODE = 'FLEET_REFUSED';

export function fleetRefusalMessage(status: number, data: any): string | null {
  return status === 403 && data?.code === FLEET_REFUSED_CODE && typeof data.error === 'string' ? data.error : null;
}

let fleetRefusalListener: ((message: string) => void) | null = null;

export function onFleetRefused(listener: (message: string) => void): () => void {
  fleetRefusalListener = listener;
  return () => {
    if (fleetRefusalListener === listener) fleetRefusalListener = null;
  };
}

let fleetSession = 0;

export function beginFleetSession(): void {
  fleetSession += 1;
}

export function currentFleetSession(): number {
  return fleetSession;
}

function noteFleetRefusal(status: number, data: any, session: number): boolean {
  const message = fleetRefusalMessage(status, data);
  if (message === null || session !== fleetSession) return false;
  fleetRefusalListener?.(message);
  return true;
}

export async function reportIfFleetRefused(res: Response, session: number): Promise<boolean> {
  if (res.status !== 403) return false;
  return noteFleetRefusal(res.status, await readJson(res.clone()), session);
}

function apiError(res: Response, data: any, session: number): ApiError {
  noteFleetRefusal(res.status, data, session);
  return new ApiError(data?.message || data?.error || `The server could not complete this request (${res.status}).`, res.status);
}

async function post(url: string, body: unknown): Promise<void> {
  const session = fleetSession;
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw apiError(res, await readJson(res), session);
}

export async function fetchFleet(): Promise<FleetVehicle[]> {
  const session = fleetSession;
  const res = await fetch('/api/fleet', { credentials: 'same-origin' });
  if (!res.ok) throw apiError(res, await readJson(res), session);
  const data = await res.json();
  return Array.isArray(data?.presets) ? data.presets : [];
}

export type FleetLoadFailure = { message?: string; canRetry: boolean; needsSignOut: boolean };

export function describeFleetLoadFailure(err: unknown): FleetLoadFailure {
  if (!(err instanceof ApiError)) return { canRetry: true, needsSignOut: false };
  const needsSignOut = err.status === 401 || err.status === 403;
  return { message: err.message, canRetry: !needsSignOut, needsSignOut };
}

export async function isStoragePersistent(): Promise<boolean> {
  try {
    const res = await fetch('/api/storage-status');
    const data = await res.json();
    return res.ok && data.persistent === true;
  } catch {
    return false;
  }
}

export function saveVehicle(vehicle: FleetVehicle): Promise<void> {
  return post('/api/vehicles', vehicle);
}

const lastDiagnostic = new Map<string, string>();

export function clearDiagnosticHistory(): void {
  lastDiagnostic.clear();
}

export async function saveDiagnostic(vehicleId: string, result: DiagnosticResult): Promise<void> {
  const fingerprint = JSON.stringify([result.status, result.health_score, result.primary_diagnosis]);
  if (lastDiagnostic.get(vehicleId) === fingerprint) return;
  lastDiagnostic.set(vehicleId, fingerprint);

  await post('/api/backup/record', {
    type: 'diagnostic',
    data: {
      id: `diag-${vehicleId}-${Date.now()}`,
      vehicle_id: vehicleId,
      status: result.status,
      health_score: result.health_score,
      primary_diagnosis: result.primary_diagnosis,
      failure_probability_next_24h: result.failure_probability_next_24h,
      timestamp: new Date().toISOString(),
    },
  });
}

export function saveWorkOrder(
  workOrderNumber: string,
  vehicleId: string,
  grandTotalInr: number,
  status = 'OPEN'
): Promise<void> {
  return post('/api/backup/record', {
    type: 'work_order',
    data: {
      id: workOrderNumber,
      vehicle_id: vehicleId,
      status,
      grand_total_inr: grandTotalInr,
      createdAt: new Date().toISOString(),
    },
  });
}

export type FleetSummary = Fleet & { vehicleCount: number; userCount: number };

async function fleetRequest<T>(url: string, method: string, body?: unknown): Promise<T> {
  const session = fleetSession;
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await readJson(res);
  if (!res.ok) throw apiError(res, data, session);
  return data as T;
}

export async function listFleets(): Promise<FleetSummary[]> {
  const data = await fleetRequest<{ fleets?: FleetSummary[] }>('/api/fleets', 'GET');
  return Array.isArray(data?.fleets) ? data.fleets : [];
}

export async function createFleetWithOwner(input: {
  name: string;
  ownerName: string;
  ownerEmail: string;
}): Promise<{ fleet: Fleet; temporaryPassword: string }> {
  const data = await fleetRequest<{ fleet: Fleet; temporaryPassword: string }>('/api/fleets', 'POST', input);
  return { fleet: data.fleet, temporaryPassword: data.temporaryPassword };
}

export async function updateFleetStatus(id: string, status: Fleet['status']): Promise<Fleet> {
  const data = await fleetRequest<{ fleet: Fleet }>(`/api/fleets/${encodeURIComponent(id)}`, 'PATCH', { status });
  return data.fleet;
}

export async function switchActiveFleet(fleetId: string): Promise<void> {
  await fleetRequest('/api/fleets/active', 'POST', { fleetId });
}
