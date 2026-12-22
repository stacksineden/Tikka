"use client";

import { CARD_NAME_DEFAULT, CARD_NAME_MAX, cardNameIdeas } from "@/lib/drop";

/**
 * "What do you call this card?" (The Print, docs/REWARD_CARD.md): one reward drops only. Empty means
 * "Welcome". The name shows in gold on the card as they type; the server checks it again.
 */
export function CardNameField({
  value,
  category,
  error,
  onChange,
  dark = false,
}: {
  value: string;
  category: string;
  error?: string;
  onChange: (v: string) => void;
  /** On the night panel of the cards screen. */
  dark?: boolean;
}) {
  const ideas = cardNameIdeas(category);
  return (
    <div className="grid gap-2">
      <label htmlFor="card-name" className={`text-label font-semibold ${dark ? "text-on-night" : ""}`}>
        What do you call this card?
      </label>
      <input
        id="card-name"
        value={value}
        maxLength={CARD_NAME_MAX}
        placeholder={CARD_NAME_DEFAULT}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "card-name-err" : "card-name-hint"}
        className="input"
      />
      {error ? (
        <p id="card-name-err" role="alert" className={`text-caption font-semibold ${dark ? "text-gold" : "text-danger"}`}>
          {error}
        </p>
      ) : (
        <p id="card-name-hint" className={`text-caption ${dark ? "text-on-night-muted" : "text-ink-muted"}`}>
          Leave it empty and it says “{CARD_NAME_DEFAULT}”.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {ideas.map((idea) => (
          <button
            key={idea}
            type="button"
            onClick={() => onChange(idea)}
            aria-pressed={value === idea}
            className={`text-label min-h-11 rounded-pill border px-4 ${
              dark ? "border-on-night/40 text-on-night aria-pressed:bg-on-night aria-pressed:text-night" : "border-line-strong aria-pressed:border-brand aria-pressed:bg-brand-soft"
            }`}
          >
            {idea}
          </button>
        ))}
      </div>
    </div>
  );
}
