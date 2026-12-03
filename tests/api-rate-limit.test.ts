import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../server';

describe('overall API rate limit', () => {
  it('allows 300 API requests a minute from one IP and refuses the next', async () => {
    const ip = '10.99.0.1';
    for (let i = 0; i < 300; i++) {
      const res = await request(app).get('/api/auth/session').set('X-Forwarded-For', ip);
      expect(res.status, `request ${i + 1}`).not.toBe(429);
    }
    const over = await request(app).get('/api/auth/session').set('X-Forwarded-For', ip);
    expect(over.status).toBe(429);
    const other = await request(app).get('/api/auth/session').set('X-Forwarded-For', '10.99.0.2');
    expect(other.status).not.toBe(429);
  });

  it('does not limit the website itself', async () => {
    const ip = '10.99.0.3';
    for (let i = 0; i < 301; i++) await request(app).get('/api/auth/session').set('X-Forwarded-For', ip);
    const page = await request(app).get('/manifest.webmanifest').set('X-Forwarded-For', ip);
    expect(page.status).not.toBe(429);
  });
});
