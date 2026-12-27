/** "Working with a budget?" under a service's price, in every page style: opens BudgetSheet ([data-budget]). */
export function BudgetAsk({ service, option, className = "" }: { service: string; option?: string; className?: string }) {
  return (
    <button type="button" data-budget={service} data-budget-option={option} className={`inline-flex! min-h-11 items-center text-left text-[14px]! font-semibold! tracking-normal! normal-case! underline underline-offset-4 ${className}`}>
      Working with a budget?
      <span className="sr-only"> Tell us, for {service}</span>
    </button>
  );
}
