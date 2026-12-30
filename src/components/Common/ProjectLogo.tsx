import React from 'react';

interface ProjectLogoProps {
  size?: number;
  className?: string;
}

export const ProjectLogo: React.FC<ProjectLogoProps> = ({ size = 38, className = '' }) => {
  return (
    <div
      className={`relative flex items-center justify-center shrink-0 rounded-xl p-1 bg-cyan-500/10 border border-cyan-500/30 shadow-sm transition-transform duration-200 hover:scale-105 ${className}`}
      title="HA-ADS: High-Altitude Anti-Drone System"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="haadsShieldGrad" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#0369a1" stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id="haadsBorderGrad" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#0284c7" />
          </linearGradient>
          <linearGradient id="haadsMountainGrad" x1="24" y1="22" x2="24" y2="38" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#0284c7" stopOpacity="0.35" />
          </linearGradient>
        </defs>

        {/* Defense Aerospace Shield Perimeter */}
        <path
          d="M24 4L40 10V24C40 33.5 33 39.5 24 44C15 39.5 8 33.5 8 24V10L24 4Z"
          fill="url(#haadsShieldGrad)"
          stroke="url(#haadsBorderGrad)"
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {/* Upper Radar Scanning Arc */}
        <path
          d="M16 16C18.4 14 21.1 13 24 13C26.9 13 29.6 14 32 16"
          stroke="#0284c7"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeDasharray="2 2"
        />

        {/* High-Altitude Mountain Peaks Silhouette */}
        <path
          d="M13 36L20 26L24 30L29 23L35 36H13Z"
          fill="url(#haadsMountainGrad)"
          stroke="#0284c7"
          strokeWidth="1"
          strokeLinejoin="round"
        />

        {/* Anti-Drone Target Reticle Rings */}
        <circle cx="24" cy="22" r="5.5" stroke="#0284c7" strokeWidth="1.5" strokeDasharray="3 2" />

        {/* Precision Crosshair Ticks */}
        <line x1="24" y1="13.5" x2="24" y2="16.5" stroke="#0284c7" strokeWidth="1.8" strokeLinecap="round" />
        <line x1="24" y1="27.5" x2="24" y2="30.5" stroke="#0284c7" strokeWidth="1.8" strokeLinecap="round" />
        <line x1="15.5" y1="22" x2="18.5" y2="22" stroke="#0284c7" strokeWidth="1.8" strokeLinecap="round" />
        <line x1="29.5" y1="22" x2="32.5" y2="22" stroke="#0284c7" strokeWidth="1.8" strokeLinecap="round" />

        {/* Locked Threat Central Core */}
        <circle cx="24" cy="22" r="2" fill="#ef4444" />
      </svg>
    </div>
  );
};
