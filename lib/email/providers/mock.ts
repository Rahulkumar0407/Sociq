/**
 * Mock In-Memory Email Provider for Testing and Offline Environments.
 */
import type { EmailMessage, EmailSendResult, IEmailProvider } from "../types";

export class MockEmailProvider implements IEmailProvider {
  public readonly name = "mock";
  private sentMessages: EmailMessage[] = [];
  private simulatedError: { status: number; message: string } | null = null;
  private shouldTimeout = false;

  public async send(message: EmailMessage): Promise<EmailSendResult> {
    if (this.shouldTimeout) {
      return {
        success: false,
        status: "failed",
        stage: "failed",
        provider: "mock",
        error: "Mock email request timed out.",
        idempotencyKey: message.idempotencyKey,
      };
    }

    if (this.simulatedError) {
      return {
        success: false,
        status: "failed",
        stage: "failed",
        provider: "mock",
        statusCode: this.simulatedError.status,
        error: this.simulatedError.message,
        idempotencyKey: message.idempotencyKey,
      };
    }

    this.sentMessages.push({ ...message });
    return {
      success: true,
      status: "sent",
      stage: "accepted",
      provider: "mock",
      messageId: `mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      statusCode: 202,
      idempotencyKey: message.idempotencyKey,
    };
  }

  public getSentMessages(): EmailMessage[] {
    return [...this.sentMessages];
  }

  public getLastMessage(): EmailMessage | undefined {
    return this.sentMessages[this.sentMessages.length - 1];
  }

  public findMessagesByRecipient(email: string): EmailMessage[] {
    return this.sentMessages.filter((m) => m.to.email.toLowerCase() === email.toLowerCase());
  }

  public clear(): void {
    this.sentMessages = [];
    this.simulatedError = null;
    this.shouldTimeout = false;
  }

  public simulateError(status: number, message: string): void {
    this.simulatedError = { status, message };
  }

  public simulateTimeout(timeout: boolean): void {
    this.shouldTimeout = timeout;
  }
}
