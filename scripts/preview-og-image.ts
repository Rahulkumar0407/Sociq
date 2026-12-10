/**
 * Renders the SOCIQ share card to a PNG for visual review.
 *
 *   npx tsx scripts/preview-og-image.ts [outPath]
 *
 * Uses the same renderer as app/opengraph-image.tsx, so the preview cannot
 * drift from what social crawlers receive.
 */
import { writeFile } from "node:fs/promises";
import { createShareCard } from "../lib/og/share-card";

async function main() {
  const out = process.argv[2] ?? "/tmp/opencode/sociq-og-preview.png";
  const response = await createShareCard();
  const buffer = Buffer.from(await response.arrayBuffer());
  await writeFile(out, buffer);
  console.log(`wrote ${buffer.length} bytes to ${out}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
