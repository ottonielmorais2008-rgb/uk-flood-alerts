import type { SeverityLevel } from "../lib/types";

const common = { width: 20, height: 20, viewBox: "0 0 24 24", "aria-hidden": true, focusable: false } as const;

/** Each severity has its own shape as well as its own colour. */
export function SeverityIcon({ level }: { level: SeverityLevel }) {
  switch (level) {
    case 1:
      return (
        <svg {...common}>
          <polygon points="8,2 16,2 22,8 22,16 16,22 8,22 2,16 2,8" fill="currentColor" />
          <path d="M12 6.5v7M12 16.5v1.5" stroke="var(--icon-cut)" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 2:
      return (
        <svg {...common}>
          <polygon points="12,2 23,21 1,21" fill="currentColor" />
          <path d="M12 9v6M12 17.5v1" stroke="var(--icon-cut)" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 3:
      return (
        <svg {...common}>
          <polygon points="12,2 22,12 12,22 2,12" fill="currentColor" />
          <path d="M12 7.5v5.5M12 15.5v1" stroke="var(--icon-cut)" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 4:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="10" fill="currentColor" />
          <path d="M7 12.5l3.5 3.5L17 9" fill="none" stroke="var(--icon-cut)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

export type RangeIconKind = "below" | "within" | "above" | "no-range" | "offline";

export function StatusIcon({ kind }: { kind: RangeIconKind }) {
  const stroke = { stroke: "currentColor", strokeWidth: 2.4, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <svg {...common} width={18} height={18}>
      {kind === "within" && <path d="M5 12.5l4.5 4.5L19 7" {...stroke} />}
      {kind === "above" && <path d="M12 20V5M6 11l6-6 6 6" {...stroke} />}
      {kind === "below" && <path d="M12 4v15M6 13l6 6 6-6" {...stroke} />}
      {kind === "no-range" && <path d="M5 12h14" {...stroke} />}
      {kind === "offline" && <path d="M6 6l12 12M18 6L6 18" {...stroke} />}
    </svg>
  );
}
