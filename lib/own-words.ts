// The owner's own section on the business page (booking rules, "Our promise", how they work). Owners
// type it as one box of text, so this works out what it is: a list of points, or something to read.
// Their words are never changed: only the numbers and bullets they typed come off, because the page
// draws its own.

export interface OwnPoint {
  /** "Talk" in "Talk. Book the free check.": only when every point starts that way. */
  lead?: string;
  text: string;
}
export interface OwnWords {
  /** What comes before the list, or the first paragraph. */
  intro: string | null;
  points: OwnPoint[];
  /** Paragraphs after the first, and anything after the list. */
  rest: string[];
}

const MARK = /^(?:\(?\d{1,2}[.):\-](?=\s|[^\d\s])|[-–—•*·▪✓✔➤►]|[\u2705\u2714])\ufe0f?\s*/u;
const LEAD = /^([^.:!?]{2,28})[.:]\s+(\S.*)$/;

export function ownWords(body: string): OwnWords {
  const lines = body.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim());
  const marked = lines.map((l) => MARK.test(l) && l.replace(MARK, "").length > 0);
  if (marked.filter(Boolean).length < 2) {
    const paras = body.split(/\r?\n\s*\r?\n/).map((p) => p.trim()).filter(Boolean);
    return { intro: paras[0] ?? null, points: [], rest: paras.slice(1) };
  }
  const start = marked.indexOf(true);
  const end = marked.lastIndexOf(true);
  const points: string[] = [];
  for (let i = start; i <= end; i++) {
    if (marked[i]) points.push(lines[i].replace(MARK, ""));
    // A point that runs onto the next line.
    else if (lines[i]) points[points.length - 1] += ` ${lines[i]}`;
  }
  const leads = points.map((p) => LEAD.exec(p));
  return {
    intro: lines.slice(0, start).filter(Boolean).join("\n") || null,
    points: leads.every(Boolean) ? leads.map((m) => ({ lead: m![1], text: m![2] })) : points.map((text) => ({ text })),
    rest: lines.slice(end + 1).filter(Boolean),
  };
}
