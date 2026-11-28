import { useId, type SVGProps } from 'react';

interface FinoraBrandMarkProps extends SVGProps<SVGSVGElement> {
  framed?: boolean;
}

export function FinoraBrandMark({
  className = 'w-7 h-7',
  framed = true,
  ...props
}: FinoraBrandMarkProps) {
  const uid = useId().replace(/:/g, '');
  const silverId = `finora-silver-${uid}`;
  const sheenId = `finora-sheen-${uid}`;
  const limeId = `finora-lime-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <defs>
        <linearGradient id={silverId} x1="12" y1="10" x2="50" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F7F6F0" />
          <stop offset="48%" stopColor="#C8CCC3" />
          <stop offset="100%" stopColor="#767C74" />
        </linearGradient>
        <linearGradient id={sheenId} x1="14" y1="12" x2="48" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#F1F0E8" stopOpacity="0.1" />
        </linearGradient>
        <linearGradient id={limeId} x1="20" y1="36" x2="52" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9ED44B" />
          <stop offset="55%" stopColor="#B7E36B" />
          <stop offset="100%" stopColor="#DDF6AD" />
        </linearGradient>
      </defs>
      {framed && (
        <rect
          x="3"
          y="3"
          width="58"
          height="58"
          rx="14"
          fill="#141715"
          stroke="#303631"
          strokeWidth="1.75"
        />
      )}
      <path
        d="M15 52V23.5C15 16.5964 20.5964 11 27.5 11H50L45.5 17.5H27.5C24.1863 17.5 21.5 20.1863 21.5 23.5V52H15Z"
        fill={`url(#${silverId})`}
      />
      <path
        d="M16.2 23.5C16.2 17.2592 21.2592 12.2 27.5 12.2H48.2"
        stroke={`url(#${sheenId})`}
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M21.5 34.5H34.2C39 34.5 42.5 31.6 46.4 24.6"
        stroke={`url(#${limeId})`}
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="48.5" cy="22.5" r="3" fill="#B7E36B" />
      <path d="M15 47.5H21.5V52H15V47.5Z" fill="#101211" fillOpacity="0.35" />
    </svg>
  );
}

export function CategoryIcon({
  category,
  className = 'w-4 h-4',
  color = 'currentColor',
}: {
  category: string;
  className?: string;
  color?: string;
}) {
  switch (category) {
    case 'Food':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
          <path
            d="M4.5 9.5C4.5 12.8137 6.96243 15.5 10 15.5C13.0376 15.5 15.5 12.8137 15.5 9.5H4.5Z"
            stroke={color}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M7.5 4.5C7.5 5.6 8.2 6.2 8.2 7.2M10 3.5C10 4.8 10.7 5.4 10.7 6.8M12.5 4.5C12.5 5.6 13.2 6.2 13.2 7.2"
            stroke={color}
            strokeWidth="1.3"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'Transportation':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
          <path
            d="M3.5 13.5L10 4.5L16.5 13.5L10 11.2L3.5 13.5Z"
            stroke={color}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M10 11.2V16" stroke={color} strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'Shopping':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
          <path
            d="M5 7.5H15L14.2 16H5.8L5 7.5Z"
            stroke={color}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M7.5 7.5V6C7.5 4.61929 8.61929 3.5 10 3.5C11.3807 3.5 12.5 4.61929 12.5 6V7.5"
            stroke={color}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'Education':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
          <path
            d="M3.5 6.5L10 3.5L16.5 6.5L10 9.5L3.5 6.5Z"
            stroke={color}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M6 8V13.2C6 14.5 7.8 15.8 10 15.8C12.2 15.8 14 14.5 14 13.2V8"
            stroke={color}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'Salary':
    case 'Freelance':
    case 'Allowance':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
          <path
            d="M14.5 5.5L5.5 14.5M5.5 14.5H11.5M5.5 14.5V8.5"
            stroke={color}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
          <rect
            x="4.5"
            y="4.5"
            width="11"
            height="11"
            rx="2.5"
            stroke={color}
            strokeWidth="1.4"
          />
          <circle cx="10" cy="10" r="1.5" fill={color} />
        </svg>
      );
  }
}
