"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { saveClientBirthdayAction } from "@/app/app/birthday-actions";
import { Sheet } from "@/components/today/Sheet";
import { BirthdayPicker, pickedBirthday } from "./BirthdayPicker";

/** After they've paid on Today: "When is Ada's birthday?" Saved once, never asked again. */
export function AskBirthday({ name, phone, reward, onClose, onDone }: { name: string; phone: string; reward?: string; onClose: () => void; onDone: (message: string) => void }) {
  const first = name.trim().split(/\s+/)[0] || name;
  const [when, setWhen] = useState({ month: "", day: "" });
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <Sheet title={`When is ${first}'s birthday?`} onClose={onClose}>
      {reward && <p className="text-body rounded-md bg-surface-sunken px-4 py-3">Tell {first}: &ldquo;You get {reward}.&rdquo;</p>}
      <BirthdayPicker id="ask" value={when} onChange={setWhen} />
      {error && (
        <p role="alert" className="text-caption font-semibold text-danger">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={pending}
        className="btn btn-primary min-h-13 w-full"
        onClick={() =>
          start(async () => {
            const r = await saveClientBirthdayAction(phone, pickedBirthday(when));
            if (r.ok) onDone(`Saved. ${first}'s birthday is ${r.message}.`);
            else setError(r.error);
          })
        }
      >
        {pending && <Loader2 size={18} className="animate-spin" aria-hidden="true" />} Save
      </button>
    </Sheet>
  );
}
