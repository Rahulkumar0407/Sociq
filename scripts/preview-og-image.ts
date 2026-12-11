/**
 * Renders the SOCIQ share card to a PNG for visual review.
 *
 *   npx tsx scripts/preview-og-image.ts [outPath]
 *
 * Defaults to public/og-image.png — the static file the document head points
 * crawlers at. Uses the same renderer as the previous dynamic OG routes, so
 * the committed PNG cannot drift from the renderer.
 *
 * Re-run this and commit the PNG whenever the card design changes; because X
 * caches images by URL, bump the file name (and ogImagePath) if the design
 * changes and you need X to re-fetch it.
 */
import { writeFile } from "node:fs/promises";
import { createShareCard } from "../lib/og/share-card";

async function main() {
  const out = process.argv[2] ?? "public/og-image.png";
  const response = await createShareCard();
  const buffer = Buffer.from(await response.arrayBuffer());
  await writeFile(out, buffer);
  console.log(`wrote ${buffer.length} bytes to ${out}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
