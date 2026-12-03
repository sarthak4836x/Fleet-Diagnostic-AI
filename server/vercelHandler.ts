import type { IncomingMessage, ServerResponse } from "http";
import app from "../server";

export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    const sub = url.searchParams.get("__path");
    if (sub !== null) {
      url.searchParams.delete("__path");
      const qs = url.searchParams.toString();
      req.url = `/api/${sub.replace(/^\/+/, "")}${qs ? `?${qs}` : ""}`;
    }
  } catch {
  }
  return (app as unknown as (req: IncomingMessage, res: ServerResponse) => void)(req, res);
}
