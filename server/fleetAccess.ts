import type { Request, RequestHandler, Response } from "express";
import type { Fleet, UserRole } from "../src/types";
import type { AuthedRequest } from "./auth";
import { DEMO_FLEET_ID, getFleet, getStoredVehicles } from "./fleetStore";

export const SUSPENDED_MESSAGE = "This fleet has been suspended.";
const NO_FLEET_MESSAGE = "This account is not linked to a fleet. Contact your administrator.";
export const FLEET_REFUSED_CODE = "FLEET_REFUSED";

export function sendFleetRefusal(res: Response, message: string) {
  return res.status(403).json({ error: message, code: FLEET_REFUSED_CODE });
}

export function resolveFleetId(u: { role: UserRole; fleetId?: string; activeFleetId?: string }): string | null {
  if (u.role === "developer") return u.activeFleetId ?? DEMO_FLEET_ID;
  return u.fleetId ?? null;
}

export function fleetRefusal(u: { role: UserRole }, fleet: Fleet | null): string | null {
  if (u.role === "developer") return null;
  if (!fleet) return NO_FLEET_MESSAGE;
  if (fleet.status === "suspended") return SUSPENDED_MESSAGE;
  return null;
}

export async function fleetAccessError(u: { role: UserRole; fleetId?: string; activeFleetId?: string }): Promise<string | null> {
  if (u.role === "developer") return null;
  const id = resolveFleetId(u);
  return fleetRefusal(u, id ? await getFleet(id) : null);
}

export function isCompleteVehicle(v: any): boolean {
  const text = (value: unknown) => typeof value === "string" && value.trim().length > 0;
  return (
    text(v?.vehicle_id) &&
    text(v?.unit_name) &&
    text(v?.make_model) &&
    text(v?.location) &&
    Number.isFinite(v?.engine_hours) &&
    Number.isFinite(v?.coordinates?.lat) &&
    Number.isFinite(v?.coordinates?.lng) &&
    typeof v?.telemetry === "object" &&
    v.telemetry !== null
  );
}

export function sendVehicleNotFound(res: Response) {
  return res.status(404).json({ error: "Vehicle not found." });
}

export function sendStoreUnavailable(res: Response) {
  return res.status(503).json({ error: "Fleet records are temporarily unavailable. Please try again." });
}

let demoVehicleSource: () => any[] = () => [];

export function registerDemoVehicles(source: () => any[]): void {
  demoVehicleSource = source;
}

export async function getFleetVehicles(fleetId: string): Promise<any[]> {
  if (fleetId !== DEMO_FLEET_ID) {
    return (await getStoredVehicles(fleetId)).map((v) => ({ ...v, fleet_id: fleetId }));
  }
  const merged = new Map(demoVehicleSource().map((v) => [v.vehicle_id, v]));
  try {
    for (const saved of (await getStoredVehicles(fleetId)).slice().reverse()) {
      const vehicle = { ...merged.get(saved.vehicle_id), ...saved };
      if (isCompleteVehicle(vehicle)) merged.set(saved.vehicle_id, vehicle);
    }
  } catch (err) {
    console.error("[fleet] Could not read saved vehicles:", err);
  }
  return Array.from(merged.values()).map((v) => ({ ...v, fleet_id: fleetId }));
}

export async function findFleetVehicle(fleetId: string, vehicleId: string): Promise<any | null> {
  return (await getFleetVehicles(fleetId)).find((v) => v.vehicle_id === vehicleId) ?? null;
}

export const requireFleet: RequestHandler = async (req, res, next) => {
  try {
    const id = (req as AuthedRequest).user?.fleetId;
    const known = (req as AuthedRequest).fleet;
    const fleet = known && known.id === id ? known : id ? await getFleet(id) : null;
    if (!fleet) {
      if ((req as AuthedRequest).user?.role === "developer") return void res.status(403).json({ error: NO_FLEET_MESSAGE });
      return void sendFleetRefusal(res, NO_FLEET_MESSAGE);
    }
    (req as AuthedRequest).fleet = fleet;
    next();
  } catch (err) {
    console.error("[fleet] Could not read the fleet:", err);
    sendStoreUnavailable(res);
  }
};

export function requireFleetVehicle(pick: (req: Request) => unknown): RequestHandler {
  return async (req, res, next) => {
    const id = pick(req);
    if (typeof id !== "string" || !id) return void res.status(400).json({ error: "vehicle_id is required." });
    try {
      const vehicle = await findFleetVehicle((req as AuthedRequest).fleet!.id, id);
      if (!vehicle) return void sendVehicleNotFound(res);
      (req as AuthedRequest).fleetVehicle = vehicle;
      next();
    } catch (err) {
      console.error("[fleet] Could not read vehicles:", err);
      sendStoreUnavailable(res);
    }
  };
}
