import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

/**
 * SOCIQ share card (1200x630) — the Open Graph / Twitter image.
 *
 * One job: a person who only sees this card in a feed should understand what
 * SOCIQ does. The composition states the product in one sentence on the left
 * and shows the actual pipeline — find → write in your voice → share — as a
 * compact product moment on the right.
 *
 * Palette and typography come from the shipped landing page (Graphical UI
 * system): Plus Jakarta Sans for UI text, Instrument Serif italic for the
 * editorial emphasis phrase, Solar Flare accents (#FFC24B / #F4664D /
 * #8A2E5E on cream).
 */

export const ogSize = { width: 1200, height: 630 } as const;

export const ogContentType = "image/png";

export const ogAlt =
  "SOCIQ: a tool to find interesting ideas, write in your own voice, and share them. Live on LinkedIn, with X and Instagram coming soon.";

const INK = "#2B0F20";
const SOFT = "#6E3855";
const CREAM = "#FFF6DE";
const AMBER = "#FFC24B";
const CORAL = "#F4664D";
const PLUM = "#8A2E5E";
const EMERALD = "#047857";

async function loadAssets() {
  const [medium, extraBold, serifItalic, mark] = await Promise.all([
    readFile(join(process.cwd(), "assets/og/PlusJakartaSans-Medium.ttf")),
    readFile(join(process.cwd(), "assets/og/PlusJakartaSans-ExtraBold.ttf")),
    readFile(join(process.cwd(), "assets/og/InstrumentSerif-Italic.ttf")),
    readFile(join(process.cwd(), "assets/og/sociq-mark.png")),
  ]);

  return {
    fonts: [
      { name: "Jakarta", data: medium, weight: 500 as const, style: "normal" as const },
      { name: "Jakarta", data: extraBold, weight: 800 as const, style: "normal" as const },
      { name: "Instrument Serif", data: serifItalic, weight: 400 as const, style: "italic" as const },
    ],
    markSrc: `data:image/png;base64,${mark.toString("base64")}`,
  };
}

/** Small uppercase metadata label. */
function Eyebrow({ children, color = PLUM }: { children: string; color?: string }) {
  return (
    <div
      style={{
        display: "flex",
        fontSize: 15,
        fontWeight: 800,
        letterSpacing: 2.6,
        color,
        lineHeight: 1,
      }}
    >
      {children}
    </div>
  );
}

/** White product surface used for the pipeline moments. */
function Surface({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        background: "#FFFDF7",
        border: "1px solid rgba(43,15,32,0.12)",
        borderRadius: 18,
        padding: "16px 20px",
        boxShadow: "0 14px 34px rgba(138,46,94,0.10)",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function ChannelChip({
  label,
  background,
  color,
  border,
}: {
  label: string;
  background: string;
  color: string;
  border: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        padding: "6px 13px",
        borderRadius: 999,
        fontSize: 15,
        fontWeight: 800,
        color,
        background,
        border: `1px solid ${border}`,
        lineHeight: 1.2,
      }}
    >
      {label}
    </div>
  );
}

export async function createShareCard() {
  const { fonts, markSrc } = await loadAssets();

  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width: "100%",
          height: "100%",
          background: CREAM,
          color: INK,
          position: "relative",
          overflow: "hidden",
          padding: "52px 64px 48px",
          justifyContent: "space-between",
        }}
      >
        {/* Solar Flare light fields — kept off the headline column. */}
        <div
          style={{
            position: "absolute",
            display: "flex",
            top: -300,
            right: -180,
            width: 820,
            height: 820,
            borderRadius: 9999,
            background:
              "radial-gradient(circle at 50% 50%, rgba(255,194,75,0.85) 0%, rgba(255,194,75,0.36) 36%, rgba(255,194,75,0.10) 56%, rgba(255,194,75,0) 72%, rgba(255,194,75,0) 100%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            display: "flex",
            bottom: -320,
            right: -60,
            width: 700,
            height: 700,
            borderRadius: 9999,
            background:
              "radial-gradient(circle at 50% 50%, rgba(244,102,77,0.50) 0%, rgba(244,102,77,0.18) 38%, rgba(244,102,77,0) 64%, rgba(244,102,77,0) 100%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            display: "flex",
            bottom: -380,
            right: 180,
            width: 620,
            height: 620,
            borderRadius: 9999,
            background:
              "radial-gradient(circle at 50% 50%, rgba(138,46,94,0.40) 0%, rgba(138,46,94,0.14) 40%, rgba(138,46,94,0) 66%, rgba(138,46,94,0) 100%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            display: "flex",
            top: -240,
            left: -260,
            width: 640,
            height: 640,
            borderRadius: 9999,
            background:
              "radial-gradient(circle at 50% 50%, rgba(255,246,222,0.95) 0%, rgba(255,246,222,0.35) 40%, rgba(255,246,222,0) 68%, rgba(255,246,222,0) 100%)",
          }}
        />

        {/* Header: brand mark + wordmark, domain on the right. */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={markSrc} alt="" width={46} height={46} />
            <div
              style={{
                display: "flex",
                fontSize: 30,
                fontWeight: 800,
                letterSpacing: -0.8,
                color: INK,
                lineHeight: 1,
              }}
            >
              SOCIQ
            </div>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 19,
              fontWeight: 500,
              color: "rgba(43,15,32,0.55)",
            }}
          >
            sociq.live
          </div>
        </div>

        {/* Body: statement left, product pipeline right. */}
        <div style={{ display: "flex", alignItems: "center", gap: 52 }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              width: 600,
              gap: 20,
            }}
          >
            <Eyebrow>FIND · WRITE · SHARE</Eyebrow>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                fontSize: 47,
                fontWeight: 500,
                lineHeight: 1.16,
                letterSpacing: -1.3,
                color: INK,
              }}
            >
              <div style={{ display: "flex" }}>A tool to find</div>
              <div style={{ display: "flex" }}>interesting ideas,</div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 11 }}>
                <div style={{ display: "flex" }}>write in</div>
                <div
                  style={{
                    display: "flex",
                    fontFamily: "Instrument Serif",
                    fontStyle: "italic",
                    fontSize: 58,
                    color: PLUM,
                    lineHeight: 1,
                    paddingBottom: 4,
                  }}
                >
                  your own voice,
                </div>
              </div>
              <div style={{ display: "flex" }}>and share them.</div>
            </div>
            <div
              style={{
                display: "flex",
                fontSize: 21,
                fontWeight: 500,
                color: SOFT,
                lineHeight: 1.45,
              }}
            >
              SOCIQ finds conversations worth joining, drafts the post, and
              gets it ready for your channels.
            </div>
          </div>

          {/* Product pipeline: one topic, one voice, three channels. */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              width: 390,
              gap: 12,
            }}
          >
            <Surface>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <Eyebrow>FOUND · HACKER NEWS</Eyebrow>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    background: "rgba(4,120,87,0.10)",
                    border: "1px solid rgba(4,120,87,0.28)",
                    borderRadius: 999,
                    padding: "4px 10px",
                    fontSize: 13,
                    fontWeight: 800,
                    color: EMERALD,
                    lineHeight: 1,
                  }}
                >
                  87 · ACCEPTED
                </div>
              </div>
              <div style={{ display: "flex", fontSize: 20, fontWeight: 500, lineHeight: 1.3 }}>
                AI is changing how small teams build
              </div>
            </Surface>

            <Surface>
              <Eyebrow>WRITTEN IN YOUR VOICE</Eyebrow>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <div style={{ display: "flex", width: 34, height: 8, borderRadius: 999, background: AMBER }} />
                <div style={{ display: "flex", width: 52, height: 8, borderRadius: 999, background: CORAL }} />
                <div style={{ display: "flex", width: 26, height: 8, borderRadius: 999, background: PLUM }} />
                <div style={{ display: "flex", width: 40, height: 8, borderRadius: 999, background: "rgba(43,15,32,0.35)" }} />
              </div>
              <div style={{ display: "flex", fontSize: 16, fontWeight: 500, color: SOFT }}>
                Reads like you wrote it. Because it learned how you write.
              </div>
            </Surface>

            <Surface style={{ gap: 10 }}>
              <Eyebrow>READY TO SHARE</Eyebrow>
              <div style={{ display: "flex", gap: 8 }}>
                <ChannelChip
                  label="LinkedIn"
                  background="#0077B5"
                  color="#FFFFFF"
                  border="#0077B5"
                />
                <ChannelChip
                  label="X"
                  background={INK}
                  color="#FFF6DE"
                  border={INK}
                />
                <ChannelChip
                  label="Instagram"
                  background="rgba(225,48,108,0.10)"
                  color="#BE185D"
                  border="rgba(225,48,108,0.30)"
                />
              </div>
            </Surface>

            <div
              style={{
                display: "flex",
                fontSize: 14,
                fontWeight: 500,
                color: "rgba(43,15,32,0.64)",
                paddingLeft: 2,
              }}
            >
              Live on LinkedIn today · X and Instagram coming soon
            </div>
          </div>
        </div>
      </div>
    ),
    { ...ogSize, fonts },
  );
}
