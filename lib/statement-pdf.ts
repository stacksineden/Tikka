import "server-only";

import { monthName } from "./month-report";
import { loadFonts } from "./og-art";
import { A4, readFont, TextPdf } from "./pdf-text";
import { dayLabel, INCOME_ROWS, statementDates, statementNotes, type Statement } from "./statement";
import { TOKENS as T } from "./tokens";

// The business statement as a PDF (24 Dec 2026; the founder's example: a report for an accountant): the
// totals, month by month, how the money came in, then every payment on its day with a running total that
// ends at the total on top, what was left out, and every cost. As many pages as it takes. For someone
// who doesn't know Tikka, so it's plain. Customers' names can be left off; numbers are never on it.

const M = 40;
const RIGHT = A4.width - M;
const WIDTH = RIGHT - M;
const FOOT = A4.height - 52;
const naira = (kobo: number) => (kobo < 0 ? "-" : "") + "₦" + Math.round(Math.abs(kobo) / 100).toLocaleString("en-NG");

export interface StatementBusiness {
  name: string;
  place: string;
  slug: string;
  idChecked: boolean;
}

export async function statementPdf(s: Statement, b: StatementBusiness, now: Date, o: { names: boolean } = { names: true }): Promise<Buffer> {
  const loaded = await loadFonts();
  const of = (w: number) => loaded.find((f) => f.weight === w)?.data;
  const [regular, bold] = [of(500), of(800)];
  if (!regular || !bold) throw new Error("The statement's font didn't load.");
  const d = new TextPdf({ regular: readFont(regular), bold: readFont(bold) });
  const years = s.from.slice(0, 4) !== s.to.slice(0, 4);
  const who = (name: string) => (o.names ? name : "Customer");
  let y = 0;

  const page = () => {
    d.addPage();
    y = M + 6;
  };
  /** Starts a new page when `h` doesn't fit. True when it did. */
  const room = (h: number) => {
    if (y + h <= FOOT) return false;
    page();
    return true;
  };
  const heading = (t: string, next = 40) => {
    room(34 + next);
    y += 30;
    d.text(t, M, y, { size: 13, bold: true, color: T.ink });
    y += 8;
  };
  /** A row under a thin line: the first cell on the left, the rest lined up on the right at `cols`. */
  const row = (cells: string[], cols: number[], style: { head?: boolean; strong?: boolean } = {}) => {
    room(20);
    if (!style.head) d.line(M, RIGHT, y, T.line);
    y += 14;
    const st = { size: style.head ? 8.5 : 10, color: style.head ? T.inkMuted : T.ink, bold: style.strong };
    cells.forEach((c, i) => d.text(c, i ? cols[i - 1] : M, y, { ...st, align: i ? "right" : "left" }));
    y += 6;
  };

  page();
  d.text("Business statement", M, y + 6, { size: 11, bold: true, color: T.brand });
  d.text(d.fit(b.name, WIDTH, 22, true), M, y + 31, { size: 22, bold: true, color: T.ink });
  y += 48;
  d.text([b.place, `usetikka.com/${b.slug}`, b.idChecked ? "Owner's ID checked by Tikka" : ""].filter(Boolean).join(" · "), M, y, { size: 10, color: T.inkMuted });
  y += 15;
  d.text(statementDates(s), M, y, { size: 10, bold: true, color: T.ink });
  y += 14;

  const totals: [string, string][] = [["Money in", naira(s.inKobo)]];
  if (s.keptKobo !== null && s.spentKobo !== null) totals.push(["Spent", naira(s.spentKobo)], ["Kept", naira(s.keptKobo)]);
  else if (s.averageKobo !== null) totals.push(["Average a month", naira(s.averageKobo)]);
  const each = (WIDTH - 12 * (totals.length - 1)) / totals.length;
  totals.forEach(([label, value], i) => {
    const x = M + i * (each + 12);
    d.box(x, y, each, 56, T.night);
    d.text(label, x + 14, y + 20, { size: 9.5, color: T.onNightMuted });
    d.text(value, x + 14, y + 43, { size: 19, bold: true, color: T.onNight });
  });
  y += 56;

  heading("Month by month");
  const cols = [M + WIDTH * 0.45, M + WIDTH * 0.65, M + WIDTH * 0.84, RIGHT];
  row(["Month", "Money in", "Spent", "Kept", "Customers"], cols, { head: true });
  for (const m of s.months)
    row([monthName(m.key, true) + (m.running ? " (so far)" : ""), naira(m.inKobo), m.spentKobo === null ? "Not recorded" : naira(m.spentKobo), m.keptKobo === null ? "-" : naira(m.keptKobo), String(m.customers)], cols);

  heading("How the money came in");
  for (const [k, label] of INCOME_ROWS) if (s.income[k] > 0) row([label, naira(s.income[k])], [RIGHT]);

  /* ------------------------------------------------------------------------- every payment */
  const X = { what: M + 88, how: M + 312, amount: M + 436 };
  const size = 9.5;
  const paymentsHead = (cont = false) => {
    if (cont) d.text("Money in, day by day (continued)", M, y + 4, { size: 9, bold: true, color: T.inkMuted });
    y += cont ? 20 : 12;
    const st = { size: 8.5, color: T.inkMuted };
    d.text("Who", M, y, st);
    d.text("For", X.what, y, st);
    d.text("How", X.how, y, st);
    d.text("Amount", X.amount, y, { ...st, align: "right" });
    d.text("Total so far", RIGHT, y, { ...st, align: "right" });
    y += 6;
  };
  heading("Money in, day by day", 70);
  paymentsHead();
  for (const day of s.days) {
    const lines = day.payments.map((p) => d.wrap(p.what, X.how - X.what - 10, size).slice(0, 2));
    const h = (i: number) => lines[i].length * 12 + 4;
    const all = 20 + lines.reduce((n, _, i) => n + h(i), 0);
    // A day stays together unless it's too long for that.
    if (room(all > 260 ? 20 + h(0) : all)) paymentsHead(true);
    const top = (cont = false) => {
      d.line(M, RIGHT, y, T.inkMuted, 0.75);
      y += 14;
      d.text(dayLabel(day.day, years) + (cont ? " (continued)" : ""), M, y, { size: 10, bold: true, color: T.ink });
      if (!cont) {
        d.text(naira(day.inKobo), X.amount, y, { size: 10, bold: true, color: T.ink, align: "right" });
        d.text(naira(day.soFarKobo), RIGHT, y, { size: 10, bold: true, color: T.ink, align: "right" });
      }
      y += 4;
    };
    top();
    day.payments.forEach((p, i) => {
      if (room(h(i))) {
        paymentsHead(true);
        top(true);
      }
      const st = { size, color: T.inkMuted };
      d.text(d.fit(who(p.who), X.what - M - 8, size), M, y + 11, st);
      lines[i].forEach((l, k) => d.text(l, X.what, y + 11 + k * 12, st));
      d.text(p.how, X.how, y + 11, st);
      d.text(naira(p.kobo), X.amount, y + 11, { ...st, align: "right" });
      y += h(i);
    });
    y += 3;
  }
  const total = (label: string, kobo: number) => {
    room(24);
    d.line(M, RIGHT, y, T.ink, 1.25);
    y += 16;
    d.text(label, M, y, { size: 10.5, bold: true, color: T.ink });
    d.text(naira(kobo), RIGHT, y, { size: 10.5, bold: true, color: T.ink, align: "right" });
    y += 6;
  };
  total("Total money in", s.inKobo);

  if (s.leftOut.length) {
    heading("Not in the total: cancelled bookings");
    for (const x of s.leftOut) row([d.fit(`${dayLabel(x.day, years)} · ${who(x.who)} · ${x.what}`, WIDTH - 90, 10), naira(x.kobo)], [RIGHT]);
  }

  if (s.spent.length) {
    heading("Spent, day by day");
    for (const x of s.spent) {
      const items = d.wrap(x.items.map((i) => `${i.what}${i.payTo && o.names ? ` (${i.payTo}'s pay)` : ""} ${naira(i.kobo).replace(/ /g, "")}`).join(", "), WIDTH - 88 - 80, size);
      room(items.length * 12 + 8);
      d.line(M, RIGHT, y, T.line);
      d.text(dayLabel(x.day, years), M, y + 14, { size, color: T.ink });
      items.forEach((l, k) => d.text(l, X.what, y + 14 + k * 12, { size, color: T.inkMuted }));
      d.text(naira(x.kobo), RIGHT, y + 14, { size, color: T.ink, align: "right" });
      y += items.length * 12 + 8;
    }
    total("Total spent", s.spent.reduce((n, x) => n + x.kobo, 0));
  }

  const notes = statementNotes(s, b.name).map((n) => d.wrap(n, WIDTH, 9));
  room(notes.reduce((n, l) => n + l.length * 12 + 3, 24));
  y += 24;
  for (const l of notes) {
    for (const t of l) {
      d.text(t, M, y, { size: 9, color: T.inkMuted });
      y += 12;
    }
    y += 3;
  }

  const made = now.toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long", year: "numeric" });
  for (let i = 0; i < d.pageCount; i++) {
    const st = { size: 8.5, color: T.inkMuted };
    d.text(d.fit(`${b.name} · made with Tikka on ${made}`, WIDTH - 80, 8.5), M, A4.height - 28, st, i);
    d.text(`Page ${i + 1} of ${d.pageCount}`, RIGHT, A4.height - 28, { ...st, align: "right" }, i);
  }
  return d.save(`${b.name}, business statement, ${statementDates(s)}`);
}
