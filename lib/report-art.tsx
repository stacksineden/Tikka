import "server-only";

import type { ReactNode } from "react";
import { ImageResponse } from "next/og";
import { headlineMoney, monthName, WEEKDAYS, type MonthReport } from "./month-report";
import { loadFonts } from "./og-art";
import { picturePdf } from "./pdf";
import { groupLine } from "./plus-value";
import { TOKENS } from "./tokens";

// The monthly report as one A4 page (150 dpi), drawn like Tikka's other pictures and wrapped in a
// PDF. No customer's name or number is on it: only counts, naira and service names.

const SIZE = { width: 1240, height: 1754 };
const T = TOKENS;
const naira = (kobo: number) => (kobo < 0 ? "-" : "") + "₦" + Math.round(Math.abs(kobo) / 100).toLocaleString("en-NG");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, border: `2px solid ${T.line}`, borderRadius: 20, padding: "22px 28px" }}>
      <div style={{ display: "flex", fontSize: 26, fontWeight: 800, marginBottom: 8 }}>{title}</div>
      {children}
    </div>
  );
}

export function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, padding: "8px 0", fontWeight: strong ? 800 : 500 }}>
      <div style={{ display: "flex" }}>{label}</div>
      <div style={{ display: "flex", fontWeight: 800 }}>{value}</div>
    </div>
  );
}

function BarRow({ label, value, share, width }: { label: string; value: string; share: number; width: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", fontSize: 22, padding: "6px 0" }}>
      <div style={{ display: "flex", width }}>{label}</div>
      <div style={{ display: "flex", flex: 1, height: 16, borderRadius: 8, backgroundColor: T.surface }}>
        <div style={{ display: "flex", width: `${share > 0 ? Math.max(3, share * 100) : 0}%`, height: 16, borderRadius: 8, backgroundColor: T.brand }} />
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", minWidth: 60, marginLeft: 16 }}>{value}</div>
    </div>
  );
}

function Page({ r, business, place, made }: { r: MonthReport; business: string; place: string; made: string }) {
  const money = headlineMoney(r);
  const top = Math.max(1, ...r.months.map((m) => m.inKobo));
  const most = Math.max(1, ...r.weekdays);
  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", backgroundColor: "white", color: T.ink, fontFamily: "Bricolage", fontWeight: 500, padding: "64px 72px" }}>
      <div style={{ display: "flex", fontSize: 44, fontWeight: 800 }}>{clip(business, 44)}</div>
      <div style={{ display: "flex", fontSize: 26, color: T.inkMuted, marginTop: 4 }}>
        {`Business report, ${monthName(r.key, true)}${r.range.running ? " so far" : ""}${place ? ` · ${place}` : ""}`}
      </div>

      <div style={{ display: "flex", flexDirection: "column", backgroundColor: T.night, color: T.onNight, borderRadius: 24, padding: "30px 36px", marginTop: 32 }}>
        <div style={{ display: "flex", fontSize: 24, color: T.onNightMuted }}>{money.label.replace(/^You kept/, "Kept").replace(/^You spent/, "Spent")}</div>
        <div style={{ display: "flex", fontSize: 72, fontWeight: 800, lineHeight: 1.15 }}>{naira(money.kobo)}</div>
        {money.compare && <div style={{ display: "flex", fontSize: 24 }}>{money.compare}</div>}
      </div>

      <div style={{ display: "flex", gap: 24, marginTop: 24 }}>
        <Box title="Money">
          <Line label="Came in" value={naira(r.money.inKobo)} />
          <Line label="Spent" value={r.knowsSpending ? naira(r.money.spentKobo) : "Not recorded"} />
          <Line label="Kept" value={r.knowsSpending ? naira(r.money.keptKobo) : "Not known"} strong />
        </Box>
        <Box title="Bookings and customers">
          <Line label="Customers who came in" value={String(r.people.customers)} />
          <Line label="New / came back" value={`${r.people.newCustomers} / ${r.people.returning}`} />
          <Line label="Appointments / didn't show up" value={`${r.booked} / ${r.noShows}`} />
        </Box>
      </div>

      <div style={{ display: "flex", gap: 24, marginTop: 24 }}>
        <Box title="How the money came in">
          <Line label="Online" value={naira(r.money.income.online)} />
          <Line label="Transfer" value={naira(r.money.income.transfer)} />
          <Line label="Cash" value={naira(r.money.income.cash)} />
          <Line label="Card" value={naira(r.money.income.card)} />
        </Box>
        <Box title="Best services">
          {r.money.services.length ? r.money.services.slice(0, 4).map((s) => <Line key={s.name} label={clip(s.name, 24)} value={naira(s.kobo)} />) : <Line label="None recorded" value="" />}
        </Box>
      </div>

      <div style={{ display: "flex", gap: 24, marginTop: 24 }}>
        <Box title="Money in, month by month">
          {r.months.map((m) => (
            <BarRow key={m.key} label={m.name.slice(0, 3)} value={naira(m.inKobo)} share={m.inKobo / top} width={64} />
          ))}
        </Box>
        <Box title="Visits by day">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <BarRow key={d} label={WEEKDAYS[d].slice(0, 3)} value={String(r.weekdays[d])} share={r.weekdays[d] / most} width={64} />
          ))}
        </Box>
      </div>

      {r.plus && (
        <div style={{ display: "flex", marginTop: 24 }}>
          <Box title="What Tikka Plus brought in">
            {r.plus.groups.map((g) => (
              <Line key={g.kind} label={groupLine(g)} value={g.spentKobo ? naira(g.spentKobo) : ""} />
            ))}
          </Box>
        </div>
      )}

      <div style={{ display: "flex", flex: 1 }} />
      <div style={{ display: "flex", flexDirection: "column", fontSize: 20, color: T.inkMuted, borderTop: `2px solid ${T.line}`, paddingTop: 18, lineHeight: 1.45 }}>
        <div style={{ display: "flex" }}>{`This shows only what ${clip(business, 40)} recorded in Tikka. It hasn't been checked or audited, and anything not recorded isn't here.`}</div>
        {r.missing.map((m) => (
          <div key={m.id} style={{ display: "flex" }}>
            {m.id === "spending" ? "No spending was recorded this month, so what was kept isn't shown." : "Some bookings weren't marked as came or didn't come."}
          </div>
        ))}
        <div style={{ display: "flex" }}>{`Made with Tikka on ${made} · usetikka.com`}</div>
      </div>
    </div>
  );
}

export async function reportPdf(r: MonthReport, b: { name: string; place: string }, now: Date): Promise<Buffer> {
  const made = now.toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long", year: "numeric" });
  const png = Buffer.from(await new ImageResponse(<Page r={r} business={b.name} place={b.place} made={made} />, { ...SIZE, fonts: await loadFonts() }).arrayBuffer());
  const sharp = (await import("sharp")).default;
  const jpeg = await sharp(png).flatten({ background: "white" }).jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toBuffer();
  return picturePdf(jpeg, SIZE, `${b.name}, ${monthName(r.key, true)} report`);
}
