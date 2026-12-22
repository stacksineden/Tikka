// How many people (22 Dec 2026): a group booked as one booking at an agreed price each, like four
// aso-ebi ladies' glam at ₦20,000 each. The words match set_booking_people() in
// supabase/migrations/20261231670000_booking_people.sql.

export const MAX_GROUP = 50;

const n = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");

/** "4 people × ₦20,000" (none for one person): the booking's detail. */
export function groupWords(people: number, eachKobo: number): string {
  return people > 1 ? `${people} people × ${n(eachKobo)}` : "";
}

/** "4 × ₦20,000 = ₦80,000": what the forms show under the price. */
export function groupSum(people: number, eachKobo: number): string {
  return `${people} × ${n(eachKobo)} = ${n(people * eachKobo)}`;
}

/** The booking's detail with the group's words first, replacing any earlier ones. */
export function withGroupWords(detail: string | undefined, people: number, eachKobo: number): string | undefined {
  const rest = (detail ?? "").replace(/^\d+ people × ₦[0-9,]+( \+ )?/, "");
  const out = [groupWords(people, eachKobo), rest].filter(Boolean).join(" + ").slice(0, 200);
  return out || undefined;
}

/** A whole number of people, 1 to MAX_GROUP. */
export function cleanPeople(v: unknown): number {
  const x = Math.round(Number(v));
  return Number.isFinite(x) ? Math.max(1, Math.min(MAX_GROUP, x)) : 1;
}
