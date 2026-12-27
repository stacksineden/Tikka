"use client";

import { useState } from "react";
import { Chip } from "@/components/today/Sheet";
import type { Booking, BookingRules } from "@/lib/bookings";
import { BookingsBoard } from "./BookingsBoard";

/** Staff on the owner's list (docs/STAFF_CALENDARS.md): their own bookings today and the next 7 days, or everyone's today. */
export function StaffDay({ bookings, todayIds, base, businessName, looks }: { looks?: string[];  bookings: Booking[]; todayIds: string[]; base: Omit<BookingRules, "busy" | "blocked">; businessName: string }) {
  const [everyone, setEveryone] = useState(false);
  const list = everyone ? bookings.filter((b) => todayIds.includes(b.id)) : bookings.filter((b) => b.mine);
  return (
    <div className="grid gap-3">
      <div className="flex gap-2" role="group" aria-label="Whose bookings">
        <Chip on={!everyone} onClick={() => setEveryone(false)}>
          Your bookings
        </Chip>
        <Chip on={everyone} onClick={() => setEveryone(true)}>
          Everyone today
        </Chip>
      </div>
      <BookingsBoard bookings={list} blocks={[]} services={[]} base={base} businessName={businessName} staff todayOnly={everyone} ownDay={!everyone} looks={looks} />
    </div>
  );
}
