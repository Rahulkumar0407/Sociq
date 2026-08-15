"use client";

export default function GlowingBackdrop() {
  return (
    <div className="fixed inset-0 pointer-events-none z-[-1] overflow-hidden">
      {/* Soft Pearl Slate Canvas */}
      <div className="absolute inset-0 bg-[#f8fafc]" />

      {/* Soft Ambient Light Radial Glows */}
      <div
        className="absolute -top-[15%] left-1/2 -translate-x-1/2 w-[1000px] h-[550px] opacity-60 blur-[140px] rounded-full"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(14, 165, 233, 0.12) 0%, rgba(99, 102, 241, 0.08) 50%, transparent 75%)",
        }}
      />

      <div
        className="absolute top-[40%] -left-[10%] w-[650px] h-[650px] opacity-40 blur-[150px] rounded-full"
        style={{
          background:
            "radial-gradient(circle at center, rgba(16, 185, 129, 0.08) 0%, transparent 70%)",
        }}
      />

      <div
        className="absolute top-[65%] -right-[10%] w-[650px] h-[650px] opacity-40 blur-[150px] rounded-full"
        style={{
          background:
            "radial-gradient(circle at center, rgba(14, 165, 233, 0.08) 0%, transparent 70%)",
        }}
      />

      {/* Subtle Precision Grid */}
      <div
        className="absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage: `
            linear-gradient(to right, rgba(15, 23, 42, 0.1) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(15, 23, 42, 0.1) 1px, transparent 1px)
          `,
          backgroundSize: "48px 48px",
        }}
      />
    </div>
  );
}
