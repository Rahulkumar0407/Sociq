import { DeliveryMode, SocialPlatform } from "@/lib/types";
import { PublishInput, PublishResult, SocialPublisher } from "./types";

export class AssistedPublisher implements SocialPublisher {
  readonly platform: SocialPlatform;
  readonly deliveryMode: DeliveryMode = "assisted";

  constructor(platform: SocialPlatform = "linkedin") {
    this.platform = platform;
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    // Assisted publishing does not send to a remote API.
    // It marks that the content was reviewed and processed for assisted manual publishing.
    return {
      success: true,
      platform: input.platform || this.platform,
      publishedAt: new Date(),
      externalPostId: `assisted_${input.publicationId}_${Date.now()}`,
      metadata: {
        assisted: true,
        workspaceId: input.workspaceId,
      },
    } as PublishResult;
  }
}
