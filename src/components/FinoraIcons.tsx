import type { SVGProps } from 'react';

export function FinoraBrandMark({ className = 'w-7 h-7', ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <defs>
        <linearGradient id="finora-silver" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F1F0E8" />
          <stop offset="55%" stopColor="#B8BDB5" />
          <stop offset="100%" stopColor="#656B63" />
        </linearGradient>
        <linearGradient id="finora-lime" x1="10" y1="10" x2="26" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#D3F29B" />
          <stop offset="100%" stopColor="#B7E36B" />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="32"
        height="32"
        rx="8"
        fill="#141715"
        stroke="url(#finora-silver)"
        strokeOpacity="0.45"
        strokeWidth="1.25"
      />
      <path
        d="M11.5 25V11H24.5"
        stroke="url(#finora-silver)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11.5 18H21"
        stroke="url(#finora-lime)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="24.5" cy="18" r="1.6" fill="#B7E36B" />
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
