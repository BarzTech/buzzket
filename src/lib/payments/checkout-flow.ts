export const CHECKOUT_STEPS = [
  "Tickets",
  "Your details",
  "Pay with Mobile Money",
] as const;

/** The payment panel stays hidden until the server has returned payment data. */
export function canShowPaymentInstructions(step: number, paymentInfo: unknown): boolean {
  return step === 3 && paymentInfo !== null && paymentInfo !== undefined;
}
