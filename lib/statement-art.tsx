import "server-only";

import { ImageResponse } from "next/og";
import { monthName } from "./month-report";
import { loadFonts } from "./og-art";
import { picturePdf } from "./pdf";
import { Box, Line } from "./report-art";
import { INCOME_ROWS, statementNotes, statementPeriod, type Statement } from "./statement";
import { TOKENS } from "./tokens";

// The business statement as one A4 page (150 dpi), like the monthly report's PDF (lib/report-art.tsx).
// For someone who doesn't know Tikka, so it's plain: who, the period, the totals, every month, how the
// money came in and what the numbers are. No customer is on it.

const SIZE = { width: 1240, height: 1754 };
const T = TOKENS;
const naira = (kobo: number) => (kobo < 0 ? "-" : "") + "₦" + Math.round(Math.abs(kobo) / 100).toLocaleString("en-NG");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export interface StatementBusiness {
  name: string;
  place: string;
  slug: string;
  idChecked: boolean;
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      <div style={{ display: "flex", fontSize: 22, color: T.onNightMuted }}>{label}</div>
      <div style={{ display: "flex", fontSize: 46, fontWeight: 800, lineHeight: 1.25 }}>{value}</div>
    </div>
  );
}

function Cells({ cells, head }: { cells: string[]; head?: boolean }) {
  return (
    <div style={{ display: "flex", borderTop: head ? "none" : `1px solid ${T.line}`, padding: "9px 0", fontSize: head ? 21 : 24, color: head ? T.inkMuted : T.ink }}>
      {cells.map((c, i) => (
        <div key={i} style={{ display: "flex", justifyContent: i ? "flex-end" : "flex-start", width: i ? "19%" : "24%", fontWeight: i === 1 && !head ? 800 : 500 }}>
          {c}
        </div>
      ))}
    </div>
  );
}

function Page({ s, b, made }: { s: Statement; b: StatementBusiness; made: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", backgroundColor: "white", color: T.ink, fontFamily: "Bricolage", fontWeight: 500, padding: "60px 72px" }}>
      <div style={{ display: "flex", fontSize: 24, fontWeight: 800, color: T.brand }}>Business statement</div>
      <div style={{ display: "flex", fontSize: 46, fontWeight: 800, marginTop: 4 }}>{clip(b.name, 42)}</div>
      <div style={{ display: "flex", fontSize: 25, color: T.inkMuted, marginTop: 4 }}>{[b.place, `usetikka.com/${b.slug}`].filter(Boolean).join(" · ")}</div>
      {b.idChecked && <div style={{ display: "flex", fontSize: 25, color: T.inkMuted, marginTop: 2 }}>{"Owner's ID checked by Tikka"}</div>}

      <div style={{ display: "flex", flexDirection: "column", backgroundColor: T.night, color: T.onNight, borderRadius: 24, padding: "26px 36px", marginTop: 26 }}>
        <div style={{ display: "flex", fontSize: 26, fontWeight: 800, marginBottom: 12 }}>{statementPeriod(s)}</div>
        <div style={{ display: "flex" }}>
          <Total label="Money in" value={naira(s.inKobo)} />
          {s.months.length > 1 && <Total label="Average a month" value={naira(s.averageKobo)} />}
          {s.keptKobo !== null && <Total label="Kept after spending" value={naira(s.keptKobo)} />}
        </div>
      </div>

      <div style={{ display: "flex", marginTop: 22 }}>
        <Box title="Month by month">
          <Cells head cells={["Month", "Money in", "Spent", "Kept", "Customers"]} />
          {s.months.map((m) => (
            <Cells key={m.key} cells={[monthName(m.key, true), naira(m.inKobo), m.spentKobo === null ? "Not recorded" : naira(m.spentKobo), m.keptKobo === null ? "-" : naira(m.keptKobo), String(m.customers)]} />
          ))}
        </Box>
      </div>

      <div style={{ display: "flex", gap: 24, marginTop: 22 }}>
        <Box title="How the money came in">
          {INCOME_ROWS.filter(([k]) => s.income[k] > 0).map(([k, label]) => (
            <Line key={k} label={label} value={naira(s.income[k])} />
          ))}
        </Box>
        <Box title="Customers">
          <Line label="Customers who came in" value={String(s.customers)} />
          <Line label="Came more than once" value={String(s.returning)} />
        </Box>
      </div>

      <div style={{ display: "flex", flex: 1 }} />
      <div style={{ display: "flex", flexDirection: "column", fontSize: 20, color: T.inkMuted, borderTop: `2px solid ${T.line}`, paddingTop: 16, lineHeight: 1.4 }}>
        {statementNotes(s, clip(b.name, 40)).map((n) => (
          <div key={n} style={{ display: "flex" }}>{n}</div>
        ))}
        <div style={{ display: "flex" }}>{`Made with Tikka on ${made} · usetikka.com`}</div>
      </div>
    </div>
  );
}

export async function statementPdf(s: Statement, b: StatementBusiness, now: Date): Promise<Buffer> {
  const made = now.toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long", year: "numeric" });
  const png = Buffer.from(await new ImageResponse(<Page s={s} b={b} made={made} />, { ...SIZE, fonts: await loadFonts() }).arrayBuffer());
  const sharp = (await import("sharp")).default;
  const jpeg = await sharp(png).flatten({ background: "white" }).jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toBuffer();
  return picturePdf(jpeg, SIZE, `${b.name}, business statement, ${statementPeriod(s)}`);
}
