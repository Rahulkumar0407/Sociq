import Link from "next/link";
import type { ReactNode } from "react";

interface ShimmerButtonProps {
  children: ReactNode;
  href?: string;
  className?: string;
  ariaLabel?: string;
}

export default function ShimmerButton({ children, href, className = "", ariaLabel }: ShimmerButtonProps) {
  const classes = `sociq-shimmer inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-xl bg-[#8A2E5E] px-8 py-4 font-body text-sm font-bold text-white shadow-2xl shadow-[#8A2E5E]/25 transition-[transform,background-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:bg-[#72234c] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B] active:translate-y-0 dark:bg-[#FFC24B] dark:text-[#2B0F20] dark:hover:bg-[#ffcd6b] ${className}`;

  if (href) {
    return (
      <Link href={href} aria-label={ariaLabel} className={classes}>
        {children}
      </Link>
    );
  }

  return (
    <button type="button" aria-label={ariaLabel} className={classes}>
      {children}
    </button>
  );
}
