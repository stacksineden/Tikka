/** Services where a picture of the look helps (hair, nails, lashes, makeup…), not a massage, a facial or a photo shoot. Pure. */
export const wantsLook = (service: string) =>
  /\b(makeup|make-up|glam|nails?|lash(es)?|brows?)\b/i.test(service) || !/\b(massage|facial|peel|acne|wax|waxing|spa|scrub|steam|consultation|class|training|studio|photo\w*|video\w*|shoot|portraits?|hire)\b/i.test(service);
