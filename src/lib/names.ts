/** Normalises a Thai/English personal name for comparison: drops titles, spaces and case. */
const TITLES = /^(นาย|นางสาว|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.|mr\.?|mrs\.?|ms\.?|miss)\s*/i;

export function normalizeName(name: string): string {
  return name.trim().replace(TITLES, "").replace(/\s+/g, "").toLowerCase();
}

/** True when the bank account name matches the KYC/ID-card name (app flow error 3.2). */
export function namesMatch(a: string, b: string): boolean {
  const x = normalizeName(a);
  return x.length > 0 && x === normalizeName(b);
}
