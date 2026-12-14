// "Add to calendar" for a drop that hasn't opened yet. While claims are taken on the page, Notify me
// (Tikka's WhatsApp) is off, so the page offers a calendar event for the opening time instead.
// A plain .ics file: iPhones open it in Calendar, Android phones in Google Calendar.

/** 20261215T080000Z */
function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Escape text for an .ics field (RFC 5545 §3.3.11). */
function text(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Fold lines longer than 75 octets (RFC 5545 §3.1). */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export function dropOpensIcs(o: { id: string; business: string; drop: string; startsAt: string; url: string; now?: Date }): string {
  const start = new Date(o.startsAt);
  const end = new Date(start.getTime() + 30 * 60_000);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Tikka//Drop opens//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:drop-${o.id}@usetikka.com`,
    `DTSTAMP:${stamp(o.now ?? new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${text(`${o.business}: ${o.drop} opens`)}`,
    `DESCRIPTION:${text(`Get yours here: ${o.url}`)}`,
    `URL:${o.url}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${text(`${o.drop} opens now`)}`,
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** The file name, from the drop's link: "xmas-special-drop.ics". */
export function icsFileName(dropSlug: string): string {
  return `${dropSlug.replace(/[^a-z0-9-]/gi, "") || "drop"}.ics`;
}
