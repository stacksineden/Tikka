// "They want to transfer instead?" on a payment link that's ready: the owner's own reply, from their own
// WhatsApp, for a customer who asks to pay by bank transfer to the business's account. Business-first
// words (no Tikka, no fee: the customer sees the fee on the payment page before paying). The owner
// decides who gets it; regulars can still transfer.

/** "Hi Ada, for your security and mine, I only take payments through my payment link. …" */
export function transferReply(first: string, url: string): string {
  return `Hi${first ? ` ${first}` : ""}, for your security and mine, I only take payments through my payment link. It's safe (paid through Paystack), you get a receipt straight away, and it's confirmed as soon as you pay. Here's the link again: ${url}`;
}

export const TRANSFER_REPLY_LABEL = "They want to transfer instead?";
