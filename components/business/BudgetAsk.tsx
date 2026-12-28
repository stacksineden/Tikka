import { Tag } from "lucide-react";

/**
 * "Working with a budget?" under a service's price, in every page style: opens BudgetSheet ([data-budget]).
 * An outlined button in the page's own colours, so it's seen without competing with the filled Book.
 */
export function BudgetAsk({ service, option, className = "" }: { service: string; option?: string; className?: string }) {
  return (
    <button
      type="button"
      data-budget={service}
      data-budget-option={option}
      className={`mt-3! inline-flex! min-h-11 w-fit items-center gap-2 rounded-full! border-[1.5px]! border-current/40! px-4! py-2! text-left text-[14px]! font-semibold! tracking-normal! normal-case! no-underline! ${className}`}
    >
      <Tag size={16} className="shrink-0" aria-hidden="true" />
      Working with a budget?
      <span className="sr-only"> Tell us, for {service}</span>
    </button>
  );
}
