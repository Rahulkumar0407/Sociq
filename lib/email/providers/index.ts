/**
 * Provider resolution factory.
 */
import type { IEmailProvider } from "../types";
import { BrevoProvider } from "./brevo";
import { MockEmailProvider } from "./mock";

let customProvider: IEmailProvider | null = null;
const globalMockProvider = new MockEmailProvider();

export function setCustomEmailProvider(provider: IEmailProvider | null): void {
  customProvider = provider;
}

export function getMockEmailProvider(): MockEmailProvider {
  return globalMockProvider;
}

export function resolveEmailProvider(): IEmailProvider {
  if (customProvider) return customProvider;

  const providerType = (process.env.EMAIL_PROVIDER || "").toLowerCase();

  if (providerType === "mock" || providerType === "test" || process.env.NODE_ENV === "test") {
    return globalMockProvider;
  }

  // Default to Brevo transactional email provider
  return new BrevoProvider();
}

export { BrevoProvider, MockEmailProvider };
