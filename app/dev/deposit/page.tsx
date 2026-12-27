import { notFound } from "next/navigation";
import { DepositPreview } from "./Preview";

// DEV ONLY: the booking's deposit screen in the cases that differ (components/business/DepositStep.tsx).
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <DepositPreview />;
}
