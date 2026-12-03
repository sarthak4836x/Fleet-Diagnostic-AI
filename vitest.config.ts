import fs from 'fs';
import os from 'os';
import path from 'path';
import { defineConfig } from 'vitest/config';

const runTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fleetdiag-test-'));

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    env: {
      TEMP: runTmp,
      TMP: runTmp,
      TMPDIR: runTmp,
      VERCEL: '1',
      NODE_ENV: 'test',
      GEMINI_API_KEY: '',
      SESSION_SECRET: 'test-secret-test-secret-test-secret-0123456789',
      OTP_DEMO_MODE: 'true',
      FLEETDIAG_PASSWORD_DEVELOPER: 'Test-developer-1',
      FLEETDIAG_PASSWORD_FLEET_DIRECTOR: 'Test-director-1',
      FLEETDIAG_PASSWORD_FLEET_MANAGER: 'Test-manager-1',
      FLEETDIAG_PASSWORD_TECHNICIAN: 'Test-technician-1',
      FLEETDIAG_PASSWORD_DISPATCHER: 'Test-dispatcher-1',
      FLEETDIAG_LOGIN_ALIASES_DEVELOPER: ' Owner@Example.com , owner-name,tech',
    },
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
