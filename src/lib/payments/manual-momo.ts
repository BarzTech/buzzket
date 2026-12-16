import type { MobileMoneyNetwork } from "./types";

/** Merchant accounts buyers pay into. Payments are confirmed manually by an admin. */
export const MERCHANTS: Record<MobileMoneyNetwork, {
  networkName: string;
  code: string;
  name: string;
  ussd: string;
}> = {
  mtn: { networkName: "MTN Mobile Money", code: "04454491", name: "DARREN BAZIRA", ussd: "*165*3#" },
  airtel: { networkName: "Airtel Money", code: "6993013", name: "BUZZKET", ussd: "*185*9#" },
};
