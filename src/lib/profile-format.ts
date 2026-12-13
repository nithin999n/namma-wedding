/** Display helpers shared by the member's own profile, profile cards and the profile view page. */

/** 165 → "5′5″ (165 cm)" */
export function cmToFeet(cm: number): string {
  const inches = Math.round(cm / 2.54);
  return `${Math.floor(inches / 12)}′${inches % 12}″ (${cm} cm)`;
}

/** Age in whole years on `today` (dates of birth are stored as UTC dates). */
export function ageFrom(dob: Date, today = new Date()): number {
  let age = today.getFullYear() - dob.getUTCFullYear();
  const m = today.getMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getUTCDate())) age -= 1;
  return age;
}

/** "Hubballi, Karnataka" — city first, then state; either may be missing. */
export function placeLine(city: string | null, state: string | null): string | null {
  return [city, state].filter(Boolean).join(", ") || null;
}
