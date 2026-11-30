// DEMO: reviews from booking passes (the database keeps them in public.reviews with booking_id).
// Keyed by the pass token; read by the demo store's Reviews screen and rating.

export interface DemoPassReview {
  ownerKey: string;
  name: string;
  service: string;
  rating: number;
  body?: string;
  at: string;
}

export const demoPassReviews: Map<string, DemoPassReview> = ((globalThis as { __tikkaPassReviews?: Map<string, DemoPassReview> }).__tikkaPassReviews ??= new Map());
