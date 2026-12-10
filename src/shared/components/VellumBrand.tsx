// Vellum 브랜드 모노그램 및 워드마크 SVG 컴포넌트

import type React from "react";

interface BrandLogoProps {
  className?: string;
  darkMode?: boolean;
}

/** Vellum 모노그램 마크 SVG */
export const VellumMark: React.FC<BrandLogoProps> = ({
  className = "w-5 h-5",
  darkMode = false,
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    aria-label="Vellum Mark"
  >
    <defs>
      {darkMode ? (
        <linearGradient
          id="vellum-ui-grad-dark"
          x1="32"
          y1="56"
          x2="51"
          y2="8"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      ) : (
        <linearGradient
          id="vellum-ui-grad-light"
          x1="32"
          y1="56"
          x2="51"
          y2="8"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#4F46E5" />
          <stop offset="100%" stopColor="#0EA5E9" />
        </linearGradient>
      )}
    </defs>
    <path
      d="M 22.5 8 L 32 32"
      stroke={darkMode ? "#818CF8" : "#4F46E5"}
      strokeWidth="6.5"
      strokeLinecap="round"
      opacity={darkMode ? "0.28" : "0.24"}
    />
    <path
      d="M 13 8 L 32 56"
      stroke={darkMode ? "#F8FAFC" : "#0F172A"}
      strokeWidth="6.8"
      strokeLinecap="round"
    />
    <path
      d="M 32 56 L 51 8"
      stroke={
        darkMode ? "url(#vellum-ui-grad-dark)" : "url(#vellum-ui-grad-light)"
      }
      strokeWidth="6.8"
      strokeLinecap="round"
    />
  </svg>
);

/** Vellum 전체 워드마크 로고 SVG */
export const VellumLogo: React.FC<BrandLogoProps> = ({
  className = "h-8 w-auto",
  darkMode = false,
}) => {
  const strokeInk = darkMode ? "#F8FAFC" : "#0F172A";
  const foldStroke = darkMode ? "#818CF8" : "#4F46E5";
  const foldOpacity = darkMode ? "0.28" : "0.22";
  const gradId = darkMode ? "vellum-grad-dark" : "vellum-grad-light";
  const dotFill = darkMode ? "#38BDF8" : "#4F46E5";

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 320 100"
      fill="none"
      className={className}
      aria-label="Vellum"
    >
      <defs>
        {darkMode ? (
          <linearGradient
            id="vellum-grad-dark"
            x1="46"
            y1="74"
            x2="65"
            y2="26"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#818CF8" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
        ) : (
          <linearGradient
            id="vellum-grad-light"
            x1="46"
            y1="74"
            x2="65"
            y2="26"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#4F46E5" />
            <stop offset="100%" stopColor="#0EA5E9" />
          </linearGradient>
        )}
      </defs>
      <path
        d="M 36.5 26 L 46 50"
        stroke={foldStroke}
        strokeWidth="6.5"
        strokeLinecap="round"
        opacity={foldOpacity}
      />
      <path
        d="M 27 26 L 46 74"
        stroke={strokeInk}
        strokeWidth="6.8"
        strokeLinecap="round"
      />
      <path
        d="M 46 74 L 65 26"
        stroke={`url(#${gradId})`}
        strokeWidth="6.8"
        strokeLinecap="round"
      />
      <path
        d="M 84 58 L 114 58 A 16 16 0 1 0 111 68.7"
        stroke={strokeInk}
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M 132 26 L 132 74"
        stroke={strokeInk}
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <path
        d="M 150 26 L 150 74"
        stroke={strokeInk}
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <path
        d="M 169 42 L 169 60 A 15 14 0 0 0 199 60 M 199 42 L 199 74"
        stroke={strokeInk}
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M 219 42 L 219 74 M 219 55 A 14.5 13 0 0 1 248 55 L 248 74 M 248 55 A 14.5 13 0 0 1 277 55 L 277 74"
        stroke={strokeInk}
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="292" cy="70.75" r="3.4" fill={dotFill} />
    </svg>
  );
};
