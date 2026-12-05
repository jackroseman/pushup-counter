import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { scanBundle } from './scan-bundle.mjs';

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${b64({ role })}.c2lnbmF0dXJlc2ln`;

let dir = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'scan-')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
const bundle = (js: string) => { writeFileSync(join(dir, 'app.js'), js); };

describe('scanBundle', () => {
  it('passes a clean bundle', () => {
    bundle('console.log("hello")');
    expect(scanBundle(dir)).toEqual([]);
  });
  it('passes the public anon key and a publishable key', () => {
    bundle(`const a="${jwt('anon')}";const b="sb_publishable_abc123"`);
    expect(scanBundle(dir)).toEqual([]);
  });
  it.each(['service_role', 'RESEND_API_KEY', 'VERCEL_TOKEN', 'EXPO_TOKEN', 'SUPABASE_MANAGEMENT_TOKEN', '-----BEGIN PRIVATE KEY-----'])(
    'fails a bundle containing %s',
    (marker) => {
      bundle(`x="${marker}"`);
      expect(scanBundle(dir)).toHaveLength(1);
    },
  );
  it('fails a full Supabase secret key but not the bare prefix library code mentions', () => {
    bundle('if (key.startsWith("sb_secret_")) warn()');
    expect(scanBundle(dir)).toEqual([]);
    bundle('x="sb_secret_abcdefghijklmnopqrstuvwx"');
    expect(scanBundle(dir)).toHaveLength(1);
  });
  it('fails a service-role or admin JWT', () => {
    bundle(`x="${jwt('admin')}"`);
    expect(scanBundle(dir)).toHaveLength(1);
    bundle(`x="${jwt('service_role')}"`);
    expect(scanBundle(dir).length).toBeGreaterThan(0);
  });
  it('fails an empty or missing build rather than passing silently', () => {
    expect(scanBundle(dir)).toHaveLength(1);
  });
});
