import { describe, expect, it } from 'vitest';
import { judge, type Facts } from './server-findings.js';

const ready: Facts = {
  isProduction: true,
  webUrl: 'https://app.example.com',
  operatorEmail: true,
  isEnvFileOpen: false,
  clockSeconds: 0.2,
  isDatabaseOwner: false,
  missingMigrations: [],
  websiteAnswers: true,
  apiAnswers: true,
};
const problems = (change: Partial<Facts>) =>
  judge({ ...ready, ...change })
    .filter(({ state }) => state === 'problem')
    .map(({ text }) => text);

describe('the check of the server', () => {
  it('finds nothing on a good server', () => {
    expect(problems({})).toEqual([]);
  });

  it.each<[Partial<Facts>, RegExp]>([
    [{ isProduction: false }, /NODE_ENV/],
    [{ webUrl: 'http://app.example.com' }, /https/],
    [{ isEnvFileOpen: true }, /chmod 600/],
    [{ clockSeconds: 90 }, /90 seconds wrong/],
    [{ clockSeconds: null, isDatabaseOwner: null }, /does not answer/],
    [{ isDatabaseOwner: true }, /db:login/],
    [{ missingMigrations: ['20270101_new'] }, /20270101_new/],
    [{ websiteAnswers: false }, /website does not answer/],
    [{ apiAnswers: false }, /API does not answer/],
  ])('finds %o', (change, text) => {
    const found = problems(change);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(text);
  });
});
