export function MeridianLogo({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 68 68"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
    >
      <rect width="68" height="68" rx="18" fill="#0B0E14" stroke="#1E293B" strokeWidth="2" />
      <circle cx="34" cy="34" r="19" stroke="#FFFFFF" strokeWidth="3.2" />
      <ellipse cx="34" cy="34" rx="8.5" ry="19" stroke="#FFFFFF" strokeWidth="2.5" />
      <line x1="15" y1="34" x2="53" y2="34" stroke="#FFFFFF" strokeWidth="2.3" />
      <circle cx="34" cy="34" r="4" fill="#10B981" />
    </svg>
  );
}
