import pg from 'pg';

const DONE = { rowCount: 0, rows: [], fields: [] };

const textOf = (query: unknown): string => {
  const text = typeof query === 'object' && query !== null && 'text' in query ? query.text : query;
  return typeof text === 'string' ? text : '';
};

/**
 * A connection that waits less for a database that is far away. The server still gets every command
 * in the same order. Only these answers are not waited for on their own:
 * - BEGIN goes together with the first query of the transaction, and both must succeed.
 * - COMMIT of a transaction that has only read: there is nothing that could be lost.
 *
 * With `pipeline`, queries that are started together also travel together.
 */
export class FastClient extends pg.Client {
  private begin: Promise<unknown> | undefined;
  private hasOnlyRead = false;

  // The many forms of `query` in pg cannot be written again here. Prisma uses only one of them.
  override query = ((...args: unknown[]): unknown => {
    const send = () => (super.query as (...args: unknown[]) => Promise<unknown>).apply(this, args);
    if (args.length !== 1) {
      return send();
    }

    const text = textOf(args[0]);
    if (text === 'BEGIN') {
      this.hasOnlyRead = true;
      this.begin = send();
      this.begin.catch(() => undefined);
      return Promise.resolve(DONE);
    }
    if (text === 'COMMIT' && this.hasOnlyRead) {
      send().catch(() => undefined);
      return Promise.resolve(DONE);
    }

    this.hasOnlyRead &&= /^\s*SELECT\b/i.test(text);
    const { begin } = this;
    if (begin === undefined) {
      return send();
    }
    this.begin = undefined;
    return Promise.all([begin, send()]).then(([, result]) => result);
  }) as pg.Client['query'];
}
