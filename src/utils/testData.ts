// "td.<Column>" → value from the scenario's CSV row; any other string is a literal.
export function resolveTestDataToken(testData: Record<string, unknown>, raw: string): string {
  const token = raw.trim();
  if (!token.startsWith('td.')) return raw;
  const value = token
    .slice(3)
    .split('.')
    .reduce<unknown>((obj, key) => (obj as Record<string, unknown> | undefined)?.[key], testData);
  if (value === undefined || value === null || value === '') {
    throw new Error(`Missing test data for "${token}". Check the @DataFile/@Key tags and the data file columns.`);
  }
  return String(value);
}
