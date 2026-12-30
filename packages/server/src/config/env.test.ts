import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

describe('config/env', () => {
  it('applies valid defaults for empty source env', () => {
    const env = loadEnv({});
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(4000);
    expect(env.COOKIE_SECURE).toBe(false);
    expect(env.SEED_ON_STARTUP).toBe(true);
    expect(env.SLA_HIGH_MINUTES).toBe(2);
    expect(env.SLA_URGENT_MINUTES).toBe(1);
    expect(env.SLA_POLL_INTERVAL_SECONDS).toBe(10);
  });

  it('coerces numbers and booleans from string env vars', () => {
    const env = loadEnv({
      NODE_ENV: 'production',
      PORT: '8080',
      DATABASE_URL: 'postgres://u:p@db:5432/app',
      COOKIE_SECURE: 'true',
      SEED_ON_STARTUP: 'false',
      SESSION_TTL_HOURS: '48',
      SLA_HIGH_MINUTES: '0.5',
      SLA_URGENT_MINUTES: '0.25',
      SLA_POLL_INTERVAL_SECONDS: '5',
    });
    expect(env.NODE_ENV).toBe('production');
    expect(env.PORT).toBe(8080);
    expect(env.COOKIE_SECURE).toBe(true);
    expect(env.SEED_ON_STARTUP).toBe(false);
    expect(env.SESSION_TTL_HOURS).toBe(48);
    expect(env.SLA_HIGH_MINUTES).toBe(0.5);
    expect(env.SLA_URGENT_MINUTES).toBe(0.25);
    expect(env.SLA_POLL_INTERVAL_SECONDS).toBe(5);
  });

  it('throws clear errors on invalid env values', () => {
    expect(() => loadEnv({ PORT: '99999' })).toThrow(/PORT/);
    expect(() => loadEnv({ NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
    expect(() => loadEnv({ COOKIE_SECURE: 'yes' })).toThrow(/COOKIE_SECURE/);
    expect(() => loadEnv({ SLA_HIGH_MINUTES: '0' })).toThrow(/SLA_HIGH_MINUTES/);
    expect(() => loadEnv({ SEED_DEFAULT_PASSWORD: 'short' })).toThrow(
      /SEED_DEFAULT_PASSWORD/,
    );
  });
});
