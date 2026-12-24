import "server-only";

// The business statement's data (rules in lib/statement.ts). Owners only: it reads the ledger and the
// client book. Customers' names leave here for the day-by-day list, never a number.

import { getBookings } from "./bookings-data";
import { getClients } from "./clients-data";
import { depositsOf } from "./ledger";
import { getLedger, realBusiness } from "./ledger-data";
import { dbCounterMoney } from "./ledger-db";
import { monthsToShow, pickLength, statement, statementChoices, type Statement } from "./statement";
import type { SessionUser } from "./types";

const DAY = 86_400_000;

export async function getStatement(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, asked: string | undefined, now: Date): Promise<{ s: Statement | null; choices: number[]; length: number }> {
  if (user.role !== "owner") throw new Error("Only the owner sees the statement.");
  const biz = await realBusiness(user);
  const [ledger, clients, bookings, counter] = await Promise.all([
    getLedger(user),
    getClients(user),
    // The 12 months, and ahead for deposits paid for later appointments.
    getBookings(user, new Date(now.getTime() - 400 * DAY), new Date(now.getTime() + 400 * DAY)),
    biz ? dbCounterMoney(biz) : [],
  ]);
  const input = {
    ledger,
    deposits: depositsOf(bookings.filter((x) => x.status !== "cancelled")),
    cancelled: depositsOf(bookings.filter((x) => x.status === "cancelled")),
    counter,
    clients,
    now,
  };
  const available = monthsToShow(input);
  const length = pickLength(asked, available);
  return { s: available ? statement(input, length) : null, choices: statementChoices(available), length };
}
