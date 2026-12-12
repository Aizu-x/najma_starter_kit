import { useId, type SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

/** The Najma star: four points, gold on one side and emerald on the other. */
export function StarMark(props: IconProps) {
  const id = useId();
  const clip = `${id}-clip`;
  const blur = `${id}-blur`;

  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" {...props}>
      <defs>
        <clipPath id={clip}>
          <path d="M16 1.5c.6 8 6.5 13.9 14.5 14.5-8 .6-13.9 6.5-14.5 14.5C15.4 22.5 9.5 16.6 1.5 16 9.5 15.4 15.4 9.5 16 1.5Z" />
        </clipPath>
        <filter id={blur} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3.4" />
        </filter>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="32" height="32" fill="#f1dcb8" />
        <g filter={`url(#${blur})`}>
          <circle cx="3.5" cy="15" r="8" fill="#f0b56a" />
          <circle cx="15" cy="3.5" r="8" fill="#f6d79a" />
          <circle cx="28.5" cy="17" r="9" fill="#2fc48b" />
          <circle cx="17" cy="28.5" r="8" fill="#16a184" />
        </g>
      </g>
    </svg>
  );
}

/* ─── Line icons: 24 × 24, drawn on a 1.75 stroke ─── */

function Line({ children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export const GlobeIcon = (props: IconProps) => (
  <Line {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.9 3.1 2.9 14.9 0 18M12 3c-2.9 3.1-2.9 14.9 0 18" />
  </Line>
);

export const LockIcon = (props: IconProps) => (
  <Line {...props}>
    <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
    <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
  </Line>
);

/** A person: marks a reply from someone on the bank's team. */
export const PersonIcon = (props: IconProps) => (
  <Line {...props}>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 19.5c1.2-3.3 3.8-5 7-5s5.8 1.7 7 5" />
  </Line>
);

export const PlusIcon = (props: IconProps) => (
  <Line {...props}>
    <path d="M12 5.5v13M5.5 12h13" />
  </Line>
);

export const CopyIcon = (props: IconProps) => (
  <Line {...props}>
    <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" />
    <path d="M15.5 8.5V7A2.5 2.5 0 0 0 13 4.5H7A2.5 2.5 0 0 0 4.5 7v6A2.5 2.5 0 0 0 7 15.5h1.5" />
  </Line>
);

export const CheckIcon = (props: IconProps) => (
  <Line {...props}>
    <path d="m5.5 12.5 4.25 4.25L18.5 8" />
  </Line>
);

export const ArrowDownIcon = (props: IconProps) => (
  <Line {...props}>
    <path d="M12 6v11M7.5 12.5 12 17l4.5-4.5" />
  </Line>
);

/** Points back: left on a left-to-right page. Mirror it for right-to-left. */
export const BackIcon = (props: IconProps) => (
  <Line {...props}>
    <path d="M14.5 6.5 9 12l5.5 5.5" />
  </Line>
);

export const SendIcon = (props: IconProps) => (
  <Line {...props}>
    <path d="M12 18V7M7.5 11.5 12 7l4.5 4.5" />
  </Line>
);
