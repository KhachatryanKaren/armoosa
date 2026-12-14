/** Path on the web app's own address that `next.config.ts` forwards to the API. */
export const BROWSER_API_PATH = '/api/v1';

/** Base address for calls made by the web server. */
export function serverApiUrl(): string {
  return new URL('/v1', process.env.API_URL ?? 'http://localhost:4000').toString();
}
