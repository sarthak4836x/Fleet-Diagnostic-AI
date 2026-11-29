import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import fs from 'fs';
import http from 'http';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import request from 'supertest';
import app from '../server';
import { createAccount, isEmailTaken } from '../server/auth';
import { DEMO_FLEET_ID } from '../server/fleetStore';

// The security answers can reset the password, so changing them needs the current password, not
// just a session (which may be someone else's, left open on a shared browser). Wrong passwords on
// that form are limited per session and never touch the sign-in counters or locks.

const WORKSPACE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// The app is served on loopback only, by a server this file starts and stops.
let server: http.Server;
let serverPort = 0;

beforeAll(async () => {
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  serverPort = (server.address() as net.AddressInfo).port;
  await isEmailTaken('nobody@example.com');
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

afterEach(() => vi.restoreAllMocks());

let ipCounter = 0;
const nextIp = () => `10.16.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;
const post = (url: string, body: object, cookie?: string) => {
  const r = request(server).post(url).set('X-Forwarded-For', nextIp());
  if (cookie) r.set('Cookie', cookie);
  return r.send(body);
};
const get = (url: string, cookie: string) => request(server).get(url).set('X-Forwarded-For', nextIp()).set('Cookie', cookie);

function setCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'] as unknown;
  return Array.isArray(raw) ? raw : raw ? [String(raw)] : [];
}
const clearsSession = (res: request.Response) => setCookies(res).some((c) => c.startsWith('fd_session=;') && /Max-Age=0/.test(c));

/** Signs in from a browser with no known-device cookie and returns the session cookie, as `name=value`. */
async function signIn(identifier: string, password: string): Promise<string> {
  const res = await post('/api/auth/login', { identifier, password });
  expect(res.status).toBe(200);
  const session = setCookies(res).find((c) => c.startsWith('fd_session='));
  expect(session).toBeTruthy();
  return session!.split(';')[0];
}

/** A fresh account of its own, so a test never depends on what earlier tests did. */
async function freshAccount(tag: string) {
  const { user, temporaryPassword } = await createAccount({
    name: `Reauth ${tag}`,
    email: `reauth-${tag}@example.com`,
    role: 'technician',
    fleetId: DEMO_FLEET_ID,
  });
  return { email: user.email, password: temporaryPassword };
}

const QUESTIONS = { q1: 'First depot?', q2: 'First supervisor?', q3: 'First truck?' };
const OWNER_ANSWERS = { a1: 'Owner answer one', a2: 'Owner answer two', a3: 'Owner answer three' };
const INTRUDER_ANSWERS = { a1: 'Intruder pick one', a2: 'Intruder pick two', a3: 'Intruder pick three' };
const WRONG_PASSWORD = 'Not-the-password-9';
const SIGNED_OUT = 'Too many wrong passwords, so you have been signed out. Sign in again to change your security questions.';

const saveQuestions = (session: string, answers: Record<string, string>, extra: object = {}) =>
  post('/api/security/save-questions', { ...QUESTIONS, ...answers, ...extra }, session);
const answersAccepted = async (email: string, a: Record<string, string>) =>
  (await post('/api/auth/verify-security-answers', { identifier: email, answers: [a.a1, a.a2, a.a3] })).status === 200;

/** Waits for the next second: two sign-ins of one account in the same second get the same session token. */
const nextSecond = () => new Promise((resolve) => setTimeout(resolve, 1100));

/**
 * For requests that must be refused: no connection may go anywhere but the loopback server above, and
 * no file outside the workspace (an absolute path elsewhere, a "../" path or a file: URL) may be
 * opened. Either is blocked and recorded, and the caller checks that nothing was.
 */
function guardRefusedRequests() {
  const blocked: string[] = [];
  const spies: { mockRestore: () => void }[] = [];

  const realConnect = net.Socket.prototype.connect;
  spies.push(
    vi.spyOn(net.Socket.prototype, 'connect').mockImplementation(function (this: net.Socket, ...args: any[]) {
      const first = Array.isArray(args[0]) ? args[0][0] : args[0];
      const host = first && typeof first === 'object' ? (first.path ? `pipe:${first.path}` : first.host) : args[1];
      const port = Number(first && typeof first === 'object' ? first.port : first);
      if (host !== '127.0.0.1' || port !== serverPort) {
        blocked.push(`connect ${String(host)}:${port}`);
        throw new Error('Blocked by the test: a connection outside the loopback test server');
      }
      return (realConnect as any).apply(this, args);
    } as any)
  );

  const outsideWorkspace = (target: unknown): string | null => {
    if (typeof target === 'number') return null; // an already open descriptor
    const s = target instanceof URL ? target.href : Buffer.isBuffer(target) ? target.toString() : String(target);
    if (/^file:/i.test(s) || s.split(/[\\/]+/).includes('..')) return s;
    const rel = path.relative(WORKSPACE_ROOT, path.resolve(s));
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)) ? null : s;
  };
  const guardFile = (owner: any, name: string, async: boolean) => {
    const real = owner[name];
    spies.push(
      vi.spyOn(owner, name).mockImplementation((...args: any[]) => {
        const outside = outsideWorkspace(args[0]);
        if (outside) {
          blocked.push(`${name} ${outside}`);
          const err = new Error('Blocked by the test: a file outside the workspace');
          if (async) return Promise.reject(err);
          throw err;
        }
        return real.apply(owner, args);
      })
    );
  };
  for (const name of ['open', 'openSync', 'readFile', 'readFileSync', 'writeFile', 'writeFileSync', 'appendFile', 'appendFileSync', 'createReadStream', 'createWriteStream']) {
    guardFile(fs, name, false);
  }
  for (const name of ['open', 'readFile', 'writeFile', 'appendFile']) guardFile(fs.promises, name, true);

  return {
    blocked,
    restore: () => spies.forEach((s) => s.mockRestore()),
  };
}

describe('changing security questions', () => {
  it('needs the current password: a session alone cannot replace the answers', async () => {
    const owner = await freshAccount('session-only');
    const session = await signIn(owner.email, owner.password);
    expect((await saveQuestions(session, OWNER_ANSWERS, { currentPassword: owner.password })).status).toBe(200);

    // Someone who finds the session open tries to put in answers of their own.
    const guard = guardRefusedRequests();
    const missing = await saveQuestions(session, INTRUDER_ANSWERS);
    const empty = await saveQuestions(session, INTRUDER_ANSWERS, { currentPassword: '' });
    const notText = await saveQuestions(session, INTRUDER_ANSWERS, { currentPassword: [owner.password] });
    const wrong = await saveQuestions(session, INTRUDER_ANSWERS, { currentPassword: WRONG_PASSWORD });
    guard.restore();
    expect(guard.blocked).toEqual([]);
    for (const res of [missing, empty, notText]) {
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Enter your current password to change your security questions.');
    }
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toBe('Your current password is incorrect.');
    expect(clearsSession(wrong)).toBe(false);

    // The intruder's answers cannot reset the password; the owner's still can.
    expect(await answersAccepted(owner.email, INTRUDER_ANSWERS)).toBe(false);
    expect(await answersAccepted(owner.email, OWNER_ANSWERS)).toBe(true);
  });

  it('five wrong passwords sign the session out for good, and never lock sign-in', async () => {
    const owner = await freshAccount('five-wrong');
    const session = await signIn(owner.email, owner.password);

    const guard = guardRefusedRequests();
    const results: request.Response[] = [];
    for (let i = 0; i < 5; i++) results.push(await saveQuestions(session, INTRUDER_ANSWERS, { currentPassword: `${WRONG_PASSWORD}-${i}` }));
    // The same session, even with the right password, gets no more checks.
    const afterwards = await saveQuestions(session, INTRUDER_ANSWERS, { currentPassword: owner.password });
    guard.restore();
    expect(guard.blocked).toEqual([]);

    for (const res of results.slice(0, 4)) {
      expect(res.status).toBe(400);
      expect(clearsSession(res)).toBe(false);
    }
    expect(results[4].status).toBe(401);
    expect(results[4].body.error).toBe(SIGNED_OUT);
    expect(clearsSession(results[4])).toBe(true);
    expect(afterwards.status).toBe(401);
    expect(afterwards.body.error).toBe(SIGNED_OUT);
    expect(clearsSession(afterwards)).toBe(true);

    // Sign-in was never locked, not even for a browser the account has not used before, and the new
    // session has attempts of its own.
    await nextSecond();
    const fresh = await signIn(owner.email, owner.password);
    expect((await get('/api/auth/me', fresh)).body.user.hasSecurityQuestions).toBe(false);
    expect((await saveQuestions(fresh, OWNER_ANSWERS, { currentPassword: owner.password })).status).toBe(200);
    expect((await get('/api/auth/me', fresh)).body.user.hasSecurityQuestions).toBe(true);
    expect(await answersAccepted(owner.email, OWNER_ANSWERS)).toBe(true);
  });

  it("strangers' wrong sign-ins never keep the owner from changing the questions", async () => {
    const owner = await freshAccount('strangers');
    const session = await signIn(owner.email, owner.password);

    // Anyone who knows the email locks sign-in for browsers without a known-device cookie.
    const guard = guardRefusedRequests();
    const strangers: number[] = [];
    for (let i = 0; i < 6; i++) strangers.push((await post('/api/auth/login', { identifier: owner.email, password: `Stranger-${i}-guess` })).status);
    const lockedOut = await post('/api/auth/login', { identifier: owner.email, password: owner.password });
    guard.restore();
    expect(guard.blocked).toEqual([]);
    expect(strangers).toEqual([401, 401, 401, 401, 401, 429]);
    expect(lockedOut.status).toBe(429);

    // The owner's own session still saves with the right password.
    expect((await saveQuestions(session, OWNER_ANSWERS, { currentPassword: owner.password })).status).toBe(200);
    expect(await answersAccepted(owner.email, OWNER_ANSWERS)).toBe(true);
  });
});
