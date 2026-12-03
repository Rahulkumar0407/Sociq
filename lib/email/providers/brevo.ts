/**
 * Brevo Transactional Email Provider (Official API v3).
 *
 * Implements outbound transactional email delivery via Brevo REST API:
 * POST https://api.brevo.com/v3/smtp/email
 * Reference: https://developers.brevo.com/docs/send-a-transactional-email
 */
import type { EmailMessage, EmailSendResult, IEmailProvider } from "../types";

export interface BrevoConfig {
  apiKey?: string;
  fromEmail: string;
  fromName: string;
  replyTo?: string;
  timeoutMs?: number;
}

export class BrevoProvider implements IEmailProvider {
  public readonly name = "brevo";
  private config: BrevoConfig;

  constructor(config?: Partial<BrevoConfig>) {
    this.config = {
      apiKey: config?.apiKey ?? process.env.BREVO_API_KEY,
      fromEmail: config?.fromEmail ?? process.env.SOCIQ_EMAIL_FROM_ADDRESS ?? "notifications@sociq.live",
      fromName: config?.fromName ?? process.env.SOCIQ_EMAIL_FROM_NAME ?? "SOCIQ",
      replyTo: config?.replyTo ?? process.env.SOCIQ_EMAIL_REPLY_TO ?? "rahulmait2025@gmail.com",
      timeoutMs: config?.timeoutMs ?? 10_000,
    };
  }

  public isConfigured(): boolean {
    return Boolean(this.config.apiKey && this.config.apiKey.trim().length > 0);
  }

  public async send(message: EmailMessage): Promise<EmailSendResult> {
    if (!this.isConfigured()) {
      return {
        success: false,
        status: "skipped_unconfigured",
        stage: "failed",
        provider: "brevo",
        error: "Brevo is not configured: missing BREVO_API_KEY.",
        idempotencyKey: message.idempotencyKey,
      };
    }

    const fromAddress = message.fromEmail || this.config.fromEmail;
    const fromName = message.fromName || this.config.fromName;
    const replyTo = message.replyTo || this.config.replyTo;

    const payload = {
      sender: {
        name: fromName,
        email: fromAddress,
      },
      to: [
        {
          email: message.to.email,
          name: message.to.name || undefined,
        },
      ],
      subject: message.subject,
      htmlContent: message.html,
      textContent: message.text,
      replyTo: replyTo ? { email: replyTo } : undefined,
      headers: message.idempotencyKey ? { "X-Idempotency-Key": message.idempotencyKey } : undefined,
      tags: ["sociq-transactional"],
    };

    try {
      const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": this.config.apiKey!,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(this.config.timeoutMs!),
      });

      // Brevo returns 201 Created on success with { messageId: "<...>" }
      if (response.status === 201) {
        const data = (await response.json().catch(() => ({}))) as { messageId?: string };
        const messageId = data.messageId || `brevo_${Date.now()}`;
        return {
          success: true,
          status: "sent",
          stage: "accepted",
          provider: "brevo",
          messageId,
          statusCode: 201,
          idempotencyKey: message.idempotencyKey,
        };
      }

      // Never surface Brevo's response body: it can echo the recipient address
      // and internal validation detail. Status + a stable, safe message only.
      let errorMessage = `Brevo API error (${response.status}).`;
      if (response.status === 400) {
        errorMessage =
          "Brevo rejected the request (400): invalid sender or recipient configuration.";
      } else if (response.status === 401) {
        errorMessage = "Brevo authentication failed (401): Invalid or missing BREVO_API_KEY.";
      } else if (response.status === 403) {
        errorMessage = "Brevo permission error (403): Sender identity unverified or domain not validated.";
      } else if (response.status === 404) {
        errorMessage = "Brevo endpoint not found (404).";
      } else if (response.status === 422) {
        errorMessage = "Brevo rejected the message payload (422). Check sender and recipient configuration.";
      } else if (response.status === 429) {
        errorMessage = "Brevo rate limit exceeded (429).";
      } else if (response.status >= 500) {
        errorMessage = `Brevo service error (${response.status}).`;
      }

      return {
        success: false,
        status: "failed",
        stage: "failed",
        provider: "brevo",
        statusCode: response.status,
        error: errorMessage,
        idempotencyKey: message.idempotencyKey,
      };
    } catch (err) {
      const error = err as Error;
      const isTimeout = error.name === "TimeoutError" || error.name === "AbortError";
      return {
        success: false,
        status: "failed",
        stage: "failed",
        provider: "brevo",
        // Network errors can include internal hosts; keep the message stable.
        error: isTimeout
          ? `Brevo request timed out after ${this.config.timeoutMs}ms.`
          : "Brevo request failed (network error).",
        idempotencyKey: message.idempotencyKey,
      };
    }
  }
}
