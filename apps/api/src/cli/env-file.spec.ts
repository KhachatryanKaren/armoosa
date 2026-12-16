import { describe, expect, it } from 'vitest';
import { replaceEnvValue } from './env-file.js';

describe('env file', () => {
  it('changes only the named value', () => {
    const text = '# Database\nDATABASE_URL="old"\nDIRECT_URL="owner"\n# DATABASE_URL=example\n';
    // `$&` would have a meaning in a normal replacement.
    expect(replaceEnvValue(text, 'DATABASE_URL', 'new$&')).toBe(
      '# Database\nDATABASE_URL="new$&"\nDIRECT_URL="owner"\n# DATABASE_URL=example\n',
    );
  });

  it.each(['DIRECT_URL=a\n', 'DATABASE_URL=a\nDATABASE_URL=b\n'])('refuses %j', (text) => {
    expect(() => replaceEnvValue(text, 'DATABASE_URL', 'new')).toThrow('exactly once');
  });
});
