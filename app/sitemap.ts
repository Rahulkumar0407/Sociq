import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return [
    {
      url: "https://www.sociq.live/",
      lastModified,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: "https://www.sociq.live/analytics",
      lastModified,
      changeFrequency: "weekly",
      priority: 0.7,
    },
  ];
}
