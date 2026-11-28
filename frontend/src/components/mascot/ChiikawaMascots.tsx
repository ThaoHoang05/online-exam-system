import React from "react";

type MascotProps = {
  size?: number;
  className?: string;
  mood?: "happy" | "study" | "cheer" | "sleepy" | "worried";
};

/**
 * Cute round white bear mascot (inspired by cozy Chiikawa aesthetics).
 * Pure inline SVG so it loads instantaneously and works offline.
 */
export function ChiiBear({ size = 56, className, mood = "happy" }: MascotProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Ears */}
      <circle cx="28" cy="24" r="11" fill="#FFFFFF" stroke="#4A3B36" strokeWidth="3.5" />
      <circle cx="72" cy="24" r="11" fill="#FFFFFF" stroke="#4A3B36" strokeWidth="3.5" />
      <circle cx="28" cy="25" r="5.2" fill="#FFD1DC" />
      <circle cx="72" cy="25" r="5.2" fill="#FFD1DC" />

      {/* Plump body/head */}
      <path
        d="M50 16C26 16 14 33 14 55C14 78 27 89 50 89C73 89 86 78 86 55C86 33 74 16 50 16Z"
        fill="#FFFFFF"
        stroke="#4A3B36"
        strokeWidth="3.5"
      />

      {/* Blush cheeks */}
      <ellipse cx="29" cy="60" rx="8" ry="5" fill="#FFC0D0" opacity="0.85" />
      <ellipse cx="71" cy="60" rx="8" ry="5" fill="#FFC0D0" opacity="0.85" />

      {/* Eyes */}
      {mood === "sleepy" ? (
        <>
          <path d="M33 50C35.5 52.5 39.5 52.5 42 50" stroke="#4A3B36" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M58 50C60.5 52.5 64.5 52.5 67 50" stroke="#4A3B36" strokeWidth="3.2" strokeLinecap="round" />
        </>
      ) : mood === "worried" ? (
        <>
          <circle cx="38" cy="50" r="4" fill="#4A3B36" />
          <circle cx="62" cy="50" r="4" fill="#4A3B36" />
          <circle cx="36.8" cy="48.6" r="1.4" fill="#FFFFFF" />
          <circle cx="60.8" cy="48.6" r="1.4" fill="#FFFFFF" />
          <path d="M32 42L41 44" stroke="#4A3B36" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M68 42L59 44" stroke="#4A3B36" strokeWidth="2.4" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="37.5" cy="49" r="4.2" fill="#4A3B36" />
          <circle cx="62.5" cy="49" r="4.2" fill="#4A3B36" />
          <circle cx="36" cy="47.5" r="1.6" fill="#FFFFFF" />
          <circle cx="61" cy="47.5" r="1.6" fill="#FFFFFF" />
        </>
      )}

      {/* Mouth */}
      {mood === "cheer" ? (
        <path
          d="M44 58C44 63 56 63 56 58Z"
          fill="#FF94AD"
          stroke="#4A3B36"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
      ) : mood === "worried" ? (
        <path d="M45 61C47.5 58 52.5 58 55 61" stroke="#4A3B36" strokeWidth="2.8" strokeLinecap="round" />
      ) : (
        <path
          d="M44 57C46 60.5 48.5 60.5 50 57.5C51.5 60.5 54 60.5 56 57"
          stroke="#4A3B36"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Study accessory: tiny pink pencil */}
      {mood === "study" && (
        <g transform="translate(69, 64) rotate(28)">
          <rect x="0" y="0" width="9" height="22" rx="3" fill="#FFD966" stroke="#4A3B36" strokeWidth="2.5" />
          <path d="M0 19L4.5 28L9 19" fill="#FFF3E0" stroke="#4A3B36" strokeWidth="2.2" strokeLinejoin="round" />
          <rect x="0" y="0" width="9" height="6" rx="2" fill="#FF94AD" stroke="#4A3B36" strokeWidth="2.2" />
        </g>
      )}

      {/* Cheer sparkles */}
      {mood === "cheer" && (
        <>
          <path d="M12 28L14 33L19 35L14 37L12 42L10 37L5 35L10 33Z" fill="#FFD966" />
          <path d="M88 26L89.5 30L93.5 31.5L89.5 33L88 37L86.5 33L82.5 31.5L86.5 30Z" fill="#79C7E6" />
        </>
      )}
    </svg>
  );
}

/**
 * Cute blue-capped cat buddy mascot (for Practice / blue accents).
 */
export function HachiCat({ size = 56, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" className={className} aria-hidden="true">
      {/* Cat ears */}
      <path d="M23 36L20 14L40 27Z" fill="#79C7E6" stroke="#4A3B36" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M77 36L80 14L60 27Z" fill="#79C7E6" stroke="#4A3B36" strokeWidth="3.5" strokeLinejoin="round" />

      {/* Head */}
      <path
        d="M50 18C26 18 14 35 14 56C14 78 27 89 50 89C73 89 86 78 86 56C86 35 74 18 50 18Z"
        fill="#FFFFFF"
        stroke="#4A3B36"
        strokeWidth="3.5"
      />
      {/* Blue forehead cap */}
      <path
        d="M17.5 41C24 25 36 18.5 50 18.5C64 18.5 76 25 82.5 41L66 37L50 42L34 37L17.5 41Z"
        fill="#79C7E6"
        stroke="#4A3B36"
        strokeWidth="3"
        strokeLinejoin="round"
      />

      {/* Blush */}
      <ellipse cx="29" cy="61" rx="7.5" ry="4.5" fill="#FFC0D0" opacity="0.85" />
      <ellipse cx="71" cy="61" rx="7.5" ry="4.5" fill="#FFC0D0" opacity="0.85" />

      {/* Eyes */}
      <circle cx="37.5" cy="52" r="4" fill="#4A3B36" />
      <circle cx="62.5" cy="52" r="4" fill="#4A3B36" />
      <circle cx="36" cy="50.5" r="1.5" fill="#FFFFFF" />
      <circle cx="61" cy="50.5" r="1.5" fill="#FFFFFF" />

      {/* Smile */}
      <path
        d="M44 59C46 62 48.5 62 50 59.5C51.5 62 54 62 56 59"
        stroke="#4A3B36"
        strokeWidth="2.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Cute yellow bunny mascot (for achievements / stars / timer badges).
 */
export function UsaBunny({ size = 56, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" className={className} aria-hidden="true">
      {/* Long ears */}
      <ellipse cx="36" cy="24" rx="8.5" ry="20" transform="rotate(-10 36 24)" fill="#FFF2B8" stroke="#4A3B36" strokeWidth="3.5" />
      <ellipse cx="64" cy="24" rx="8.5" ry="20" transform="rotate(10 64 24)" fill="#FFF2B8" stroke="#4A3B36" strokeWidth="3.5" />
      <ellipse cx="36" cy="25" rx="4" ry="12" transform="rotate(-10 36 25)" fill="#FFC8D6" />
      <ellipse cx="64" cy="25" rx="4" ry="12" transform="rotate(10 64 25)" fill="#FFC8D6" />

      {/* Round head */}
      <path
        d="M50 32C28 32 16 45 16 64C16 81 29 90 50 90C71 90 84 81 84 64C84 45 72 32 50 32Z"
        fill="#FFF2B8"
        stroke="#4A3B36"
        strokeWidth="3.5"
      />

      {/* Blush */}
      <ellipse cx="31" cy="67" rx="7" ry="4.5" fill="#FFB5C8" opacity="0.85" />
      <ellipse cx="69" cy="67" rx="7" ry="4.5" fill="#FFB5C8" opacity="0.85" />

      {/* Eyes */}
      <circle cx="38" cy="59" r="3.8" fill="#4A3B36" />
      <circle cx="62" cy="59" r="3.8" fill="#4A3B36" />
      <circle cx="36.8" cy="57.8" r="1.4" fill="#FFFFFF" />
      <circle cx="60.8" cy="57.8" r="1.4" fill="#FFFFFF" />

      {/* Happy mouth */}
      <path d="M45 66C47 69.5 53 69.5 55 66" stroke="#4A3B36" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Tiny cute star / sparkle sticker used as decorative accent.
 */
export function SparkleIcon({ size = 18, color = "#FFD966" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2L14.6 9.4L22 12L14.6 14.6L12 22L9.4 14.6L2 12L9.4 9.4L12 2Z"
        fill={color}
      />
    </svg>
  );
}
