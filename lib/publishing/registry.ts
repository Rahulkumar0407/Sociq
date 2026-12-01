import { DeliveryMode, SocialPlatform } from "@/lib/types";
import { AssistedPublisher } from "./assisted";
import { LinkedInPublisher } from "./linkedin";
import { InstagramPublisher } from "./instagram";
import { XPublisher } from "./x";
import { SocialPublisher } from "./types";
import { enforcePlatformAvailable } from "@/lib/platformAvailability";

const registry = new Map<string, SocialPublisher>();

// Initialize default singletons
registry.set("assisted:all", new AssistedPublisher());
registry.set("api:linkedin", new LinkedInPublisher());
registry.set("api:instagram", new InstagramPublisher());
registry.set("api:x", new XPublisher());

/**
 * Register a custom publisher instance (useful for testing or platform extensions)
 */
export function registerPublisher(key: string, publisher: SocialPublisher): void {
  registry.set(key, publisher);
}

/**
 * Resolves the appropriate publisher implementation based on platform and delivery mode.
 * Defaults to AssistedPublisher if the platform does not have an API publisher or mode is assisted.
 */
export function getPublisher(
  platform: SocialPlatform,
  deliveryMode: DeliveryMode = "api"
): SocialPublisher {
  // A disabled/unsupported platform must never resolve to any publisher —
  // including the assisted fallback below, which "succeeds" locally with a
  // synthetic id. Historical records are unaffected: no lookup or delete
  // happens here, only resolution for a would-be execution path.
  enforcePlatformAvailable(platform, "publish content");

  if (deliveryMode === "assisted") {
    return registry.get("assisted:all") || new AssistedPublisher(platform);
  }

  const key = `api:${platform}`;
  const publisher = registry.get(key);

  if (publisher) {
    return publisher;
  }

  // If no direct API publisher exists for this platform yet, fall back to AssistedPublisher
  return registry.get("assisted:all") || new AssistedPublisher(platform);
}
