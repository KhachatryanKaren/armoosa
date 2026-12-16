'use client';

import { useEffect } from 'react';
import { reportError } from '@/lib/error-report';

/** When even the frame of the website breaks. Its texts and styles may be missing too. */
export default function GlobalError({ error }: { error: unknown }) {
  useEffect(() => reportError(error), [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: 'sans-serif', textAlign: 'center', padding: '4rem 1rem' }}>
        <h1 style={{ fontSize: '1.25rem' }}>This page stopped working</h1>
        <p>Load it again. Everything that was saved is safe.</p>
        <button type="button" onClick={() => window.location.reload()}>
          Load again
        </button>
      </body>
    </html>
  );
}
