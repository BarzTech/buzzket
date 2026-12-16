export type PaymentProviderType = "manual_momo";

export type MobileMoneyNetwork = "mtn" | "airtel";

export type ManualPaymentStatus =
  | "pending"
  | "pending_payment"
  | "payment_submitted"
  | "paid"
  | "payment_approved"
  | "payment_rejected"
  | "cancelled"
  | "expired";

export interface ManualVerificationItem {
  id: string;
  eventId: string;
  eventTitle: string;
  eventDate: string;
  eventVenue: string;
  buyerName: string;
  buyerPhone: string;
  ticketTier: string;
  qty: number;
  ticketNumbers: string[];
  unitPrice: number;
  total: number;
  subtotal: number;
  fees: number;
  paymentMethod: string;
  paymentProvider: string;
  transactionId: string;
  merchantCode: string;
  status: ManualPaymentStatus;
  rejectionReason: string | null;
  createdAt: string;
  verifiedAt: string | null;
  verifiedBy: string | null;
  smsSentAt: string | null;
  smsError: string | null;
  smsDeliveryStatus: "pending" | "accepted" | "queued" | "sent" | "delivered" | "failed";
  ticketGenerationStatus: string;
  ticketGenerationError: string | null;
  isDuplicateTx?: boolean;
  duplicateOrderIds?: string[];
}
