const BROWSERS = [['Edg/', 'Edge'], ['OPR/', 'Opera'], ['Firefox/', 'Firefox'], ['Chrome/', 'Chrome'], ['Safari/', 'Safari']] as const;
const SYSTEMS = [['Windows', 'Windows'], ['Android', 'Android'], ['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Mac OS', 'macOS'], ['Linux', 'Linux']] as const;

/** Such as "Chrome on Windows". Leaves out versions, which change every month. */
export function describeDevice(userAgent: string | null | undefined): string {
  const find = (known: readonly (readonly [string, string])[]) => known.find(([token]) => userAgent?.includes(token))?.[1];
  return `${find(BROWSERS) ?? 'An unknown browser'} on ${find(SYSTEMS) ?? 'an unknown device'}`;
}
