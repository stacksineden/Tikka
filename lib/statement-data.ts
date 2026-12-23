import "server-only";

// The business statement's data (rules in lib/statement.ts). Owners only: it reads the ledger and the
// client book, and only naira, months and counts leave here, never a customer's name or number.

import { getBookings } from "./bookings-data";
import { getClients } from "./clients-data";
import { depositsOf } from "./ledger";
import { getLedger } from "./ledger-data";
import { finishedMonths, pickLength, statement, statementChoices, type Statement } from "./statement";
import type { SessionUser } from "./types";

const DAY = 86_400_000;

export async function getStatement(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, asked: string | undefined, now: Date): Promise<{ s: Statement | null; choices: number[]; length: number }> {
  if (user.role !== "owner") throw new Error("Only the owner sees the statement.");
  const [ledger, clients, bookings] = await Promise.all([
    getLedger(user),
    getClients(user),
    // The 12 finished months, and ahead for deposits paid for later appointments.
    getBookings(user, new Date(now.getTime() - 400 * DAY), new Date(now.getTime() + 400 * DAY)),
  ]);
  const input = { ledger, deposits: depositsOf(bookings), clients, now };
  const available = finishedMonths(input);
  const length = pickLength(asked, available);
  return { s: available ? statement(input, length) : null, choices: statementChoices(available), length };
}
