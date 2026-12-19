/**
 * Whether this work belongs on the board of one person.
 * A trip's own dispatchers count before those of its driver. Work of nobody is shown to everybody.
 */
export function isMyWork(
  own: readonly string[],
  inherited: readonly string[],
  userId: string,
): boolean {
  const responsible = own.length > 0 ? own : inherited;
  return responsible.length === 0 || responsible.includes(userId);
}
