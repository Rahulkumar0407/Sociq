/**
 * The fixed top spectrum strip: the Sunset Bands recipe as a static
 * four-stop gradient — Eggshell → Kerria Gold → Vermilion → Aubergine,
 * left to right, from the same palette tokens `sunset-recipe.ts` uses.
 *
 * Painted in CSS on purpose: the landing page runs no canvas and no WebGL.
 * The strip is decorative, so it is out of the accessibility tree.
 */
export default function SunsetSpectrumStrip({
  height = 6,
  className,
}: {
  height?: number;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={className}
      style={{
        display: "block",
        width: "100%",
        height,
        background:
          "linear-gradient(90deg, #FFF1CF 0%, #F8B500 32%, #EB6101 66%, #824880 100%)",
      }}
    />
  );
}
