import { describe, expect, it } from 'vitest';
import { envSchema } from './env-schema.js';

const values = {
  DATABASE_URL: 'postgresql://a:b@localhost:1/test',
  AUTH_SECRET: 'x'.repeat(32),
  DATA_KEY: Buffer.alloc(32, 1).toString('base64'),
};
const production = { ...values, NODE_ENV: 'production', WEB_URL: 'https://app.example.com' };

describe('the settings', () => {
  it('open the API to the network only during development', () => {
    expect(envSchema.parse(values).API_HOST).toBeUndefined();
    expect(envSchema.parse(production).API_HOST).toBe('127.0.0.1');
    expect(envSchema.parse({ ...production, API_HOST: '0.0.0.0' }).API_HOST).toBe('0.0.0.0');
  });

  it('refuse an address without encryption in production', () => {
    const at = (WEB_URL: string) => envSchema.safeParse({ ...production, WEB_URL }).success;
    expect(at('http://app.example.com')).toBe(false);
    expect(at('http://localhost:3000')).toBe(true);
    expect(envSchema.safeParse({ ...values, WEB_URL: 'http://192.168.1.5:3000' }).success).toBe(
      true,
    );
  });

  it('accept an empty email of the operator, as in the example file', () => {
    expect(envSchema.parse({ ...values, OPERATOR_EMAIL: '' }).OPERATOR_EMAIL).toBeUndefined();
    expect(envSchema.safeParse({ ...values, OPERATOR_EMAIL: 'nobody' }).success).toBe(false);
  });
});
