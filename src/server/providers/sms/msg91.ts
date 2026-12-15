import "server-only";
import type { SmsProvider } from "./types";

/**
 * MSG91 "Send SMS via Flow" (v5). Indian SMS must use a DLT-registered sender ID and template:
 * create the template in the MSG91 dashboard (Flow) with the approved DLT template text and one variable,
 * ##otp##, and link it to your sender ID and DLT entity there. MSG91 then applies the DLT IDs itself.
 *
 * NOT YET TESTED against MSG91 (waiting for DLT approval). Test with a real number before setting SMS_ENABLED=true.
 */
export class Msg91SmsProvider implements SmsProvider {
  readonly name = "msg91";

  constructor(
    private readonly cfg: { authKey: string; templateId: string; senderId?: string; dltEntityId?: string; dltTemplateId?: string },
  ) {}

  async sendOtp(phone: string, code: string): Promise<void> {
    const mobile = phone.replace(/\D/g, ""); // "+91 98765 43210" → "919876543210"
    const res = await fetch("https://control.msg91.com/api/v5/flow", {
      method: "POST",
      headers: { authkey: this.cfg.authKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        template_id: this.cfg.templateId,
        // Used when the flow's sender is set to "FromAPI"; otherwise MSG91 uses the sender linked to the flow.
        ...(this.cfg.senderId ? { sender: this.cfg.senderId } : {}),
        short_url: "0",
        recipients: [{ mobiles: mobile, otp: code }],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as { type?: string; message?: string };
    if (!res.ok || body.type === "error") {
      // Never log the code or the auth key.
      throw new Error(`MSG91 rejected the SMS (${res.status}): ${String(body.message ?? "").slice(0, 200)}`);
    }
  }
}
