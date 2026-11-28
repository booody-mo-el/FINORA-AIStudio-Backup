import { useId, type SVGProps } from 'react';

export type FinoraLogoVariant = 'metallic' | 'mono-dark' | 'mono-light';

interface FinoraBrandMarkProps extends SVGProps<SVGSVGElement> {
  framed?: boolean;
  variant?: FinoraLogoVariant;
}

interface FinoraWordmarkProps extends SVGProps<SVGSVGElement> {
  variant?: FinoraLogoVariant;
}

export function FinoraBrandMark({
  className = 'w-7 h-7',
  framed = true,
  variant = 'metallic',
  ...props
}: FinoraBrandMarkProps) {
  const uid = useId().replace(/:/g, '');
  const silverId = `finora-silver-${uid}`;
  const titaniumId = `finora-titanium-${uid}`;
  const wingId = `finora-wing-${uid}`;
  const ridgeId = `finora-ridge-${uid}`;
  const sheenId = `finora-sheen-${uid}`;

  const isMonoDark = variant === 'mono-dark';
  const isMonoLight = variant === 'mono-light';
  const isMono = isMonoDark || isMonoLight;

  const spineFill = isMonoDark
    ? '#929890'
    : isMonoLight
      ? '#4E5550'
      : `url(#${titaniumId})`;

  const crestFill = isMonoDark
    ? '#F1F0E8'
    : isMonoLight
      ? '#101211'
      : `url(#${silverId})`;

  const wingFill = isMonoDark
    ? '#F1F0E8'
    : isMonoLight
      ? '#101211'
      : `url(#${wingId})`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      {...props}
    >
      {!isMono && (
        <defs>
          <linearGradient id={silverId} x1="14" y1="10" x2="52" y2="46" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F7F6F0" />
            <stop offset="46%" stopColor="#D7DAD5" />
            <stop offset="100%" stopColor="#8A9188" />
          </linearGradient>
          <linearGradient id={titaniumId} x1="15" y1="30" x2="23" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#3E4540" />
            <stop offset="100%" stopColor="#202522" />
          </linearGradient>
          <linearGradient id={wingId} x1="22" y1="39" x2="49" y2="23" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#AAB0A8" />
            <stop offset="52%" stopColor="#E2E4DE" />
            <stop offset="100%" stopColor="#F7F6F0" />
          </linearGradient>
          <linearGradient id={ridgeId} x1="23" y1="37" x2="48" y2="23" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8BC43E" />
            <stop offset="55%" stopColor="#B7E36B" />
            <stop offset="100%" stopColor="#E6F8BF" />
          </linearGradient>
          <linearGradient id={sheenId} x1="16" y1="12" x2="50" y2="18" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#F1F0E8" stopOpacity="0.12" />
          </linearGradient>
        </defs>
      )}

      {framed && (
        <rect
          x="3"
          y="3"
          width="58"
          height="58"
          rx="14"
          fill={isMonoLight ? '#F1F0E8' : '#141715'}
          stroke={isMonoLight ? '#C9CDC6' : '#303631'}
          strokeWidth="1.75"
        />
      )}

      {/* Counter-folded dark titanium vertical spine */}
      <path
        d="M15 54V43.5L22.4 30.6V48.5C22.4 51.4 19.6 54 15 54Z"
        fill={spineFill}
        fillOpacity={isMono ? 0.72 : 1}
      />

      {/* Primary sculpted metallic silver horizon ribbon */}
      <path
        d="M15 45V29C15 17.2 21.8 10.5 34.5 10.5C42.2 10.5 48.2 11.1 53 12.2C49.4 16.0 44.2 17.6 35.8 17.6C26.2 17.6 22.4 21.2 22.4 30.8V32.4L15 45Z"
        fill={crestFill}
      />

      {!isMono && (
        <path
          d="M16.3 29.2C16.3 18.2 22.4 11.8 34.5 11.8C41.4 11.8 46.7 12.2 50.8 13.0"
          stroke={`url(#${sheenId})`}
          strokeWidth="1.15"
          strokeLinecap="round"
        />
      )}

      {/* Interlocking kinetic growth wing */}
      <path
        d="M24.2 35.4C30.4 35.4 35.6 33.8 41.2 29.8C44.4 27.5 46.8 25.4 48.8 23.2C47.0 28.4 43.8 32.6 38.8 35.9C33.6 39.3 28.2 40.3 21.8 40.3L24.2 35.4Z"
        fill={wingFill}
      />

      {!isMono && (
        <>
          <path
            d="M21.8 40.3C28.2 40.3 33.6 39.3 38.8 35.9C43.2 33.0 46.2 29.4 48.0 25.0C46.0 29.2 42.5 32.6 37.9 35.4C33.0 38.4 27.8 39.2 22.4 39.2L21.8 40.3Z"
            fill="#252B28"
            fillOpacity="0.72"
          />
          <path
            d="M24.4 36.1C30.8 36.1 36.2 34.3 41.8 30.1C44.7 27.9 46.9 25.8 48.6 23.6"
            stroke={`url(#${ridgeId})`}
            strokeWidth="1.55"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
}

export function FinoraWordmark({
  className = 'h-4 w-auto',
  variant = 'metallic',
  ...props
}: FinoraWordmarkProps) {
  const uid = useId().replace(/:/g, '');
  const gradId = `finora-wm-${uid}`;
  const isMonoLight = variant === 'mono-light';
  const isMonoDark = variant === 'mono-dark';

  const fill = isMonoLight
    ? '#101211'
    : isMonoDark
      ? '#F1F0E8'
      : `url(#${gradId})`;

  return (
    <svg
      viewBox="78 23 167 26"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="FINORA"
      {...props}
    >
      {!isMonoLight && !isMonoDark && (
        <defs>
          <linearGradient id={gradId} x1="78" y1="24" x2="245" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F5F4EE" />
            <stop offset="62%" stopColor="#E5E4DC" />
            <stop offset="100%" stopColor="#C8CCC3" />
          </linearGradient>
        </defs>
      )}
      <g fill={fill}>
        <path d="M78 24H97.5V27.6H82.2V34.1H95V37.7H82.2V48H78V24Z" />
        <path d="M107 24H111.2V48H107V24Z" />
        <path d="M122 24H126.3L139.3 41.2V24H143.5V48H139.4L126.2 30.6V48H122V24Z" />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M166.1 23.6C173.4 23.6 178.7 28.9 178.7 36C178.7 43.1 173.4 48.4 166.1 48.4C158.8 48.4 153.5 43.1 153.5 36C153.5 28.9 158.8 23.6 166.1 23.6ZM166.1 27.5C161.2 27.5 157.7 31.1 157.7 36C157.7 40.9 161.2 44.5 166.1 44.5C171.0 44.5 174.5 40.9 174.5 36C174.5 31.1 171.0 27.5 166.1 27.5Z"
        />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M188.5 24H200.1C205.2 24 208.6 26.9 208.6 31.5C208.6 35.2 206.3 37.9 202.4 38.7L209.3 48H204.3L197.9 39H192.7V48H188.5V24ZM192.7 27.6V35.4H199.6C202.6 35.4 204.4 33.9 204.4 31.5C204.4 29.1 202.6 27.6 199.6 27.6H192.7Z"
        />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M229.3 24H233.7L244.5 48H239.9L237.3 41.8H225.7L223.1 48H218.5L229.3 24ZM227.2 38.2H235.8L231.5 28.4L227.2 38.2Z"
        />
      </g>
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
