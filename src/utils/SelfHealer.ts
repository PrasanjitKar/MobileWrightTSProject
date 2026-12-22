import { Locator, Screen } from 'mobilewright';

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const toCamelCase = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+(.)/g, (_, c: string) => c.toUpperCase())
    .replace(/[^a-zA-Z0-9]/g, '');

/** Candidate locators derived from a human-readable hint such as "Login Button". Public API only. */
export function healCandidates(screen: Screen, hint: string): Locator[] {
  const pattern = new RegExp(escapeRegExp(hint.replace(/\s+(button|field|input|link|tab)$/i, '')), 'i');
  return [
    screen.getByTestId(toCamelCase(hint)),
    screen.getByLabel(hint, { exact: false }),
    screen.getByText(pattern),
    screen.getByRole('button', { name: pattern }),
    screen.getByPlaceholder(hint),
  ];
}

/** Returns the first candidate visible within `timeout`, or undefined (caller rethrows the original error). */
export async function findHealedLocator(screen: Screen, hint: string, timeout = 5_000): Promise<Locator | undefined> {
  const candidates = healCandidates(screen, hint);
  try {
    await candidates
      .reduce((a, b) => a.or(b))
      .first()
      .waitFor({ state: 'visible', timeout });
  } catch {
    return undefined;
  }
  for (const candidate of candidates) {
    if (
      await candidate
        .first()
        .isVisible()
        .catch(() => false)
    )
      return candidate.first();
  }
  return undefined;
}
