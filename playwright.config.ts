import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT) || 3187;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npx tsx e2e/server.ts',
    url: `${baseURL}/api/auth/me`,
    reuseExistingServer: false,
    timeout: 120_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
    stdout: 'ignore',
    stderr: 'pipe',
    env: {
      PORT: String(port),
      FLEETDIAG_HOST: '127.0.0.1',
      DISABLE_HMR: 'true',
      SESSION_SECRET: 'e2e-secret-e2e-secret-e2e-secret-0123456789',
      OTP_DEMO_MODE: 'true',
      GEMINI_API_KEY: '',
      FLEETDIAG_PASSWORD_DEVELOPER: 'Test-developer-1',
      FLEETDIAG_PASSWORD_FLEET_DIRECTOR: 'Test-director-1',
      FLEETDIAG_PASSWORD_FLEET_MANAGER: 'Test-manager-1',
      FLEETDIAG_PASSWORD_TECHNICIAN: 'Test-technician-1',
      FLEETDIAG_PASSWORD_DISPATCHER: 'Test-dispatcher-1',
    },
  },
});
