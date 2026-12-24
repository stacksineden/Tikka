// DEV ONLY: a made-up business for /dev/statement (screen and PDF).
import type { Client } from "./clients";
import type { DepositIn, Ledger } from "./ledger";
import { pickLength, statement, statementChoices, type Statement } from "./statement";

export function sampleStatement(o: { months?: string; spending: boolean }): { s: Statement; choices: number[]; length: number } {
  const now = new Date("2027-01-04T12:00:00Z");
  const names = ["Bisi", "Tolu", "Chioma", "Aisha", "Funke", "Ngozi", "Halima"];
  const items = ["Knotless braids", "Soft glam makeup", "Gele tying", "Bridal makeup, 4 people × ₦20,000 + soft glam for the bride's mother,"];
  const sales: Ledger["sales"] = [];
  const expenses: Ledger["expenses"] = [];
  const people = new Map<number, string[]>();
  for (let m = 0; m < 12; m++) {
    const count = [14, 12, 17, 15, 19, 16, 18, 22, 20, 24, 23, 36][m];
    for (let i = 0; i < count; i++) {
      const at = new Date(Date.UTC(2026, m, 1 + Math.floor((i * 27) / count), 10)).toISOString();
      const kobo = [2_500_000, 3_000_000, 1_200_000, 1_500_000][i % 4];
      sales.push({ id: `${m}-${i}`, at, name: names[(m + i) % 7], item: items[i % 4], totalKobo: kobo, payments: [{ at, kobo, method: (["transfer", "transfer", "cash", "pay_link", "card"] as const)[i % 5] }] });
      const who = (m * 11 + i * 5) % 90;
      people.set(who, [...(people.get(who) ?? []), at]);
    }
    if (o.spending || m > 8) expenses.push({ id: `e${m}`, at: new Date(Date.UTC(2026, m, 6, 10)).toISOString(), kind: "Products", kobo: 6_500_000 + m * 550_000 });
  }
  const clients = [...people].map(([k, ats]) => ({ key: `c${k}`, name: "Customer", history: ats.map((at) => ({ at, kind: "sale", title: "Braids", paidKobo: 1, owedKobo: 0, status: "paid", methods: [] })) })) as unknown as Client[];
  const deposits: DepositIn[] = [{ at: "2026-12-19T10:00:00Z", kobo: 1_000_000, name: "Zainab", item: "Bridal makeup", method: "transfer" }, { at: "2027-01-02T10:00:00Z", kobo: 2_000_000, name: "Ada", item: "Soft glam makeup" }];
  const cancelled: DepositIn[] = [{ at: "2026-12-08T10:00:00Z", kobo: 1_200_000, name: "Bola", item: "Soft glam makeup", method: "transfer" }];
  const counter = [{ at: "2026-12-21T10:00:00Z", kobo: 1_500_000, name: "Kemi" }];
  const length = pickLength(o.months, 12);
  return { s: statement({ ledger: { sales, expenses, regular: [] }, deposits, cancelled, counter, clients, now }, length), choices: statementChoices(12), length };
}
