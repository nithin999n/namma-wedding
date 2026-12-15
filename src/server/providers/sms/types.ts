/** Sends SMS. Only one-time codes for now; the provider decides the wording through its DLT-approved template. */
export interface SmsProvider {
  readonly name: string;
  /** `phone` is "+91 98765 43210". Throws if the SMS could not be handed to the gateway. */
  sendOtp(phone: string, code: string): Promise<void>;
}
