/**
 * HTML Entity Decoding Utility
 *
 * Normalizes HTML entities at ingestion boundaries (RSS, HackerNews, ArXiv, GitHub)
 * before content is saved to the database.
 */

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  copy: "©",
  reg: "®",
  trade: "™",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  bull: "•",
  prime: "′",
};

export function decodeHtmlEntities(text: string | null | undefined): string {
  if (!text) return "";

  let decoded = text;

  // Run two passes in case of double encoding (e.g. &amp;#x27;)
  for (let pass = 0; pass < 2; pass++) {
    const prev = decoded;

    // Hex entities: &#x27;, &#x3C;, etc.
    decoded = decoded.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      try {
        const codePoint = parseInt(hex, 16);
        return String.fromCodePoint(codePoint);
      } catch {
        return _;
      }
    });

    // Decimal entities: &#39;, &#38;, etc.
    decoded = decoded.replace(/&#([0-9]+);/g, (_, dec) => {
      try {
        const codePoint = parseInt(dec, 10);
        return String.fromCodePoint(codePoint);
      } catch {
        return _;
      }
    });

    // Named entities: &amp;, &quot;, etc.
    decoded = decoded.replace(/&([a-zA-Z]+);/g, (match, entity) => {
      const lower = entity.toLowerCase();
      return NAMED_ENTITIES[lower] ?? match;
    });

    if (decoded === prev) break;
  }

  return decoded;
}
