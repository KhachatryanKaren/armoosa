import { errorReportSchema } from '@armoosa/contracts';
import { describe, expect, it } from 'vitest';
import { describeError } from './error-report';

const here = { origin: 'https://app.test', pathname: '/oakview/trips' };
const failed = (stack: string) =>
  Object.assign(new TypeError('Maria Alvarez is undefined'), { stack });

describe('describeError', () => {
  it('names the place, and never repeats the text of the error', () => {
    const report = describeError(
      failed(
        [
          'TypeError: Maria Alvarez is undefined',
          '    at Object.save (https://app.test/_next/static/chunks/a1.js?v=2:10:20)',
          '    at async https://app.test/_next/static/chunks/b2.js:3:4',
          '    at new Promise (<anonymous>)',
        ].join('\n'),
      ),
      here,
    );
    expect(report).toEqual({
      type: 'TypeError',
      code: null,
      place: [
        'at Object.save (/_next/static/chunks/a1.js:10:20)',
        'at (/_next/static/chunks/b2.js:3:4)',
      ],
      page: '/oakview/trips',
    });
    expect(errorReportSchema.safeParse(report).success).toBe(true);
  });

  it('understands Firefox and Safari', () => {
    const report = describeError(
      failed('save@https://app.test/_next/a.js:1:2\n@https://app.test/_next/b.js:3:4\n'),
      here,
    );
    expect(report?.place).toEqual(['at save (/_next/a.js:1:2)', 'at (/_next/b.js:3:4)']);
    expect(errorReportSchema.safeParse(report).success).toBe(true);
  });

  it('ignores what is not from this website', () => {
    expect(describeError(failed('    at x (chrome-extension://abc/a.js:1:2)'), here)).toBeNull();
    expect(describeError('text', here)).toBeNull();
  });
});
