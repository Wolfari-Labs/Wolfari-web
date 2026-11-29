import type { CSSProperties } from 'react';

type MarkProps = { className?: string | undefined; style?: CSSProperties | undefined };

/** Four-point Wolfari star (identity board spark). Inline so it scales without an image box. */
export function Spark({ className, style }: MarkProps) {
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M12 2Q13.6 10.4 22 12Q13.6 13.6 12 22Q10.4 13.6 2 12Q10.4 10.4 12 2Z"
        fill="#EBA82C"
      />
      <path
        d="M12 6.2Q12.7 11.3 17.8 12Q12.7 12.7 12 17.8Q11.3 12.7 6.2 12Q11.3 11.3 12 6.2Z"
        fill="#F6C445"
      />
      <circle cx="12" cy="12" r="2.3" fill="#B7791F" />
      <circle cx="12" cy="12" r="1.05" fill="#FFF4D6" />
    </svg>
  );
}

export function CompassFace({ className, style }: MarkProps) {
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="24" cy="24" r="22.2" fill="#FFFFFF" stroke="#1F2A44" strokeWidth="1.6" />
      <circle
        cx="24"
        cy="24"
        r="17.6"
        fill="#DCE9FF"
        fillOpacity="0.55"
        stroke="#DCE9FF"
        strokeWidth="1.2"
      />
      <path d="M24 3.6 25.6 7.4H22.4Z" fill="#245CB8" />
      <g fill="#1F2A44">
        <circle cx="44.4" cy="24" r="1.1" />
        <circle cx="24" cy="44.4" r="1.1" />
        <circle cx="3.6" cy="24" r="1.1" />
      </g>
    </svg>
  );
}

export function CompassNeedle({ className, style }: MarkProps) {
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M24 9.5Q26.1 21.9 38.5 24Q26.1 26.1 24 38.5Q21.9 26.1 9.5 24Q21.9 21.9 24 9.5Z"
        fill="#F6C445"
        stroke="#1F2A44"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M24 9.5Q26.1 21.9 24 24Q21.9 21.9 24 9.5Z" fill="#EBA82C" />
      <circle cx="24" cy="24" r="2.6" fill="#1F2A44" />
      <circle cx="24" cy="24" r="1.1" fill="#FFF4D6" />
    </svg>
  );
}
