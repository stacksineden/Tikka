import { ArrowUpRight } from "lucide-react";
import { storesLink } from "@/lib/stores";

/** Product sellers' way to Tikka Stores from the landing page (it replaced Tikka Studio, 21 Dec 2026). */
export function StudioStrip() {
  return (
    <section aria-labelledby="stores-strip-h" className="bg-surface px-5 py-12 sm:px-6 sm:py-16">
      <div className="mx-auto grid max-w-6xl items-center gap-4 rounded-card border border-line bg-surface-raised px-5 py-6 sm:grid-cols-[1fr_auto] sm:px-8 sm:py-8">
        <div className="grid gap-1.5">
          <h2 id="stores-strip-h" className="text-heading">Sell clothes, wigs or other products?</h2>
          <p className="text-body-lg max-w-2xl text-ink-muted">
            Tikka Stores builds your own online store, in your colours and on your own name, in hours. Customers pay straight into your bank account.
          </p>
        </div>
        <a href={storesLink("tikka-home")} className="btn btn-lg btn-secondary justify-self-start">
          See Tikka Stores <ArrowUpRight aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}
