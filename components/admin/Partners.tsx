import Link from "next/link";
import { adminLinkPartnerBusinessAction, adminPartnerPayoutAction, adminPausePartnerAction, adminSavePartnerAction, adminSavePartnerBankAction } from "@/app/app/actions";
import { ActionForm } from "@/components/admin/ActionForm";
import { SaveButton } from "@/components/admin/SaveButton";
import { CopyLink } from "@/components/dashboard/CopyLink";
import { count, naira, shortDate } from "@/lib/format";
import { formatNgPhone } from "@/lib/setup";
import { koboToNaira } from "@/lib/pricing";
import { partnerLink, partnerMessage, partnerPageLink, partnerTotals, type Partner } from "@/lib/partners";

// Tikka admin → Growth → Partners (supabase/migrations/20261231320000_partners.sql): people outside
// Tikka with their own /join link, the businesses that came through it, and what Tikka owes them.

const money = (kobo: number) => naira(koboToNaira(kobo));
const field = "min-h-11 w-full rounded-md border border-line-strong/50 bg-surface-raised px-3 text-body";
const card = "rounded-card border border-line bg-surface-raised p-4";

function PartnerFields({ p }: { p?: Partner }) {
  const id = p?.id ?? "new";
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1">
        <span className="text-label">Name</span>
        <input name="name" required minLength={2} maxLength={60} defaultValue={p?.name} className={field} autoComplete="off" id={`pn-${id}`} />
      </label>
      <label className="grid gap-1">
        <span className="text-label">WhatsApp number</span>
        <input name="phone" required inputMode="tel" defaultValue={p ? formatNgPhone(p.phone) : undefined} placeholder="0803 000 0000" className={field} autoComplete="off" />
      </label>
      <label className="grid gap-1">
        <span className="text-label">
          Their code <span className="font-normal text-ink-muted">{p ? "(changing it breaks the old link)" : "(optional: from their name)"}</span>
        </span>
        <input name="code" defaultValue={p?.code} placeholder="e.g. ada" maxLength={20} className={`${field} font-mono`} autoComplete="off" autoCapitalize="none" />
      </label>
      <label className="grid gap-1">
        <span className="text-label">
          Note <span className="font-normal text-ink-muted">(optional)</span>
        </span>
        <input name="note" defaultValue={p?.note} maxLength={300} placeholder="Who they are, what you agreed" className={field} autoComplete="off" />
      </label>
    </div>
  );
}

/** today: YYYY-MM-DD in WAT, from the page (for the payout day). */
/** banks: Paystack's list of Nigerian banks (empty when Paystack isn't set up: then the bank is typed). */
export function Partners({ partners, today, banks = [] }: { partners: Partner[]; today: string; banks?: { code: string; name: string }[] }) {
  return (
    <div className="grid gap-3">
      <details className={card} open={partners.length === 0}>
        <summary className="text-label min-h-11 cursor-pointer content-center text-brand">Add a partner</summary>
        <ActionForm action={adminSavePartnerAction.bind(null, null)} className="mt-3 grid gap-3" buttonClassName="btn btn-primary min-h-11 px-5 text-label justify-self-start" label="Add partner">
          <PartnerFields />
        </ActionForm>
      </details>

      {partners.length === 0 ? (
        <p className="text-body text-ink-muted">No partners yet.</p>
      ) : (
        <ul className="grid gap-3">
          {partners.map((p) => {
            const t = partnerTotals(p);
            const link = partnerLink(p.code);
            const active = p.businesses.filter((b) => b.active).length;
            const wa = `https://wa.me/${p.phone.replace(/\D/g, "")}?text=${encodeURIComponent(partnerMessage(p.name, p.code, p.pageToken))}`;
            return (
              <li key={p.id} className={`${card} grid gap-3`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-body font-semibold">
                      {p.name}
                      {p.pausedAt && <span className="ml-2 rounded-pill bg-surface-sunken px-2 py-0.5 text-[12px] font-semibold text-ink-muted">Paused</span>}
                    </p>
                    <p className="text-caption text-ink-muted">
                      Code <span className="font-mono text-ink">{p.code}</span> · {formatNgPhone(p.phone)} · since {shortDate(p.createdAt)}
                      {p.note ? ` · ${p.note}` : ""}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-caption text-ink-muted">Owed</p>
                    <p className={`text-title font-mono text-[20px] ${t.owedKobo > 0 ? "text-ink" : "text-ink-muted"}`}>{money(t.owedKobo)}</p>
                  </div>
                </div>

                <CopyLink url={link} />

                <div className="flex flex-wrap gap-2">
                  <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-secondary min-h-11 px-4 text-label">
                    Send {p.name.split(/\s+/)[0]} their link
                  </a>
                  <a href={partnerPageLink(p.pageToken, "")} target="_blank" rel="noopener noreferrer" className="btn btn-secondary min-h-11 px-4 text-label">
                    Their page
                  </a>
                  <form action={adminPausePartnerAction.bind(null, p.id, !p.pausedAt)}>
                    <SaveButton className="btn btn-secondary min-h-11 px-4 text-label">{p.pausedAt ? "Start their link again" : "Pause their link"}</SaveButton>
                  </form>
                </div>

                <dl className="grid grid-cols-3 gap-2 text-center">
                  {(
                    [
                      ["Businesses", `${count(p.businesses.length)}`, `${count(active)} active`],
                      ["Earned", money(t.earnedKobo), `${money(p.bonusKobo)} bonus · ${money(p.shareKobo)} Plus`],
                      ["Paid", money(t.paidKobo), `${count(p.payouts.length)} payout${p.payouts.length === 1 ? "" : "s"}`],
                    ] as const
                  ).map(([label, value, sub]) => (
                    <div key={label} className="rounded-md bg-surface-sunken p-2">
                      <dt className="text-caption text-ink-muted">{label}</dt>
                      <dd className="font-mono text-body font-semibold">{value}</dd>
                      <dd className="text-[11px] leading-4 text-ink-muted">{sub}</dd>
                    </div>
                  ))}
                </dl>

                {p.businesses.length > 0 && (
                  <ul className="grid gap-2">
                    {p.businesses.map((b) => (
                      <li key={b.id} className="grid gap-1.5 rounded-md border border-line p-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <Link href={`/admin/b/${b.slug}`} className="text-body font-semibold text-brand underline">
                            {b.name}
                          </Link>
                          <span className="text-caption text-ink-muted">Joined {shortDate(b.joinedAt)}</span>
                        </div>
                        <ul className="flex flex-wrap gap-1.5 text-[12px]">
                          <li className={`rounded-pill px-2.5 py-1 ${b.active ? "bg-success-soft text-success" : "bg-surface-sunken text-ink-muted"}`}>{b.active ? "Active" : "Not active yet"}</li>
                          <li className={`rounded-pill px-2.5 py-1 ${b.firstDepositAt ? "bg-success-soft text-success" : "bg-surface-sunken text-ink-muted"}`}>
                            {b.firstDepositAt ? `First deposit ${shortDate(b.firstDepositAt)} · ${money(100_000)}` : "No online deposit yet"}
                          </li>
                          <li className={`rounded-pill px-2.5 py-1 ${b.plusKobo > 0 ? "bg-success-soft text-success" : "bg-surface-sunken text-ink-muted"}`}>
                            {b.plusKobo > 0 ? `Plus ${money(b.plusKobo)} · 30% ${money(Math.round(b.plusKobo * 0.3))}` : "No Plus yet"}
                          </li>
                          {b.suspended && <li className="rounded-pill bg-danger-soft px-2.5 py-1 text-danger">Suspended</li>}
                        </ul>
                      </li>
                    ))}
                  </ul>
                )}

                <details className="rounded-md border border-line p-3" open={!p.bank}>
                  <summary className="text-label min-h-11 cursor-pointer content-center text-brand">
                    {p.bank ? `Pay to: ${p.bank.name} · ${p.bank.number}${p.bank.accountName ? ` · ${p.bank.accountName}` : ""}` : "Add their bank account"}
                  </summary>
                  {p.bank ? (
                    <p className="text-caption mt-1 text-ink-muted">
                      {p.bank.accountName ? "The name came from the bank." : "We couldn't check the name with the bank: check it before you send money."} Saved {p.bank.setAt ? shortDate(p.bank.setAt) : ""}. To change it, type the new one below.
                    </p>
                  ) : (
                    <p className="text-caption mt-1 text-ink-muted">Ask {p.name.split(/\s+/)[0]} for their bank and account number on WhatsApp. We check the name with the bank before saving.</p>
                  )}
                  <ActionForm action={adminSavePartnerBankAction.bind(null, p.id)} className="mt-2 grid gap-3" label={p.bank ? "Save new account" : "Save account"}>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="grid gap-1">
                        <span className="text-label">Bank</span>
                        {banks.length ? (
                          <select name="bank" required defaultValue={p.bank?.code ?? ""} className={field}>
                            <option value="" disabled>
                              Pick their bank
                            </option>
                            {banks.map((b) => (
                              <option key={b.code} value={b.code}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input name="bankName" required defaultValue={p.bank?.name} placeholder="e.g. GTBank" className={field} autoComplete="off" />
                        )}
                      </label>
                      <label className="grid gap-1">
                        <span className="text-label">Account number</span>
                        <input name="number" required inputMode="numeric" maxLength={13} placeholder="10 digits" className={`${field} font-mono`} autoComplete="off" />
                      </label>
                    </div>
                  </ActionForm>
                  {p.bank && (
                    <ActionForm action={adminSavePartnerBankAction.bind(null, p.id)} className="mt-3 border-t border-line pt-3" label="Remove this account">
                      <input type="hidden" name="remove" value="1" />
                    </ActionForm>
                  )}
                </details>

                <details className="rounded-md border border-line p-3">
                  <summary className="text-label min-h-11 cursor-pointer content-center text-brand">Record a payout</summary>
                  <ActionForm action={adminPartnerPayoutAction.bind(null, p.id)} className="mt-2 grid gap-3" label="Save payout">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="grid gap-1">
                        <span className="text-label">Amount sent (₦)</span>
                        <input name="amount" required inputMode="numeric" defaultValue={t.owedKobo ? koboToNaira(t.owedKobo) : undefined} className={`${field} font-mono`} autoComplete="off" />
                      </label>
                      <label className="grid gap-1">
                        <span className="text-label">Day</span>
                        <input name="paidOn" type="date" defaultValue={today} max={today} className={field} />
                      </label>
                      <label className="grid gap-1">
                        <span className="text-label">
                          Note <span className="font-normal text-ink-muted">(optional)</span>
                        </span>
                        <input name="note" maxLength={200} placeholder="e.g. November, by transfer" className={field} autoComplete="off" />
                      </label>
                    </div>
                  </ActionForm>
                  {p.payouts.length > 0 && (
                    <ul className="mt-3 grid gap-1 text-caption">
                      {p.payouts.map((o, i) => (
                        <li key={i} className="flex justify-between gap-2 border-t border-line pt-1">
                          <span>
                            {shortDate(o.paidOn)}
                            {o.note ? ` · ${o.note}` : ""}
                          </span>
                          <span className="font-mono">{money(o.amountKobo)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </details>

                <details className="rounded-md border border-line p-3">
                  <summary className="text-label min-h-11 cursor-pointer content-center text-brand">Add a business their link missed</summary>
                  <p className="text-caption mt-1 text-ink-muted">When a business says they came through {p.name.split(/\s+/)[0]} but isn&apos;t listed (they signed up on another phone, or too late). Only one that nobody brought.</p>
                  <ActionForm action={adminLinkPartnerBusinessAction.bind(null, p.id)} className="mt-2 grid gap-3" label="Add business">
                    <label className="grid gap-1">
                      <span className="text-label">Their page link</span>
                      <input name="slug" required placeholder="usetikka.com/glowstudio" className={field} autoComplete="off" autoCapitalize="none" />
                    </label>
                  </ActionForm>
                </details>

                <details className="rounded-md border border-line p-3">
                  <summary className="text-label min-h-11 cursor-pointer content-center text-brand">Change their details</summary>
                  <ActionForm action={adminSavePartnerAction.bind(null, p.id)} className="mt-2 grid gap-3">
                    <PartnerFields p={p} />
                  </ActionForm>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
