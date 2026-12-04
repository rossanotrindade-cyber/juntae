/** Ícones autorais em traço simples (24×24). Decorativos por padrão: aria-hidden. */
type IconName = "home" | "games" | "analytics" | "pool" | "profile" | "camera" | "calendar" | "star" | "refresh" | "wifi-off" | "chevron";

const paths: Record<IconName, React.ReactNode> = {
  home: <path d="M3 11.5 12 4l9 7.5M5.5 9.5V20h5v-5.5h3V20h5V9.5" />,
  games: (
    <>
      <rect x="4" y="3.5" width="16" height="17" rx="2.5" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </>
  ),
  analytics: <path d="M4 20h16M7 16v-5M12 16V7M17 16v-8" />,
  pool: (
    <>
      <circle cx="8.5" cy="9" r="3" />
      <circle cx="16" cy="9" r="2.5" />
      <path d="M3.5 19c.6-3 2.6-4.5 5-4.5s4.4 1.5 5 4.5M14 14.6c2.6-.4 4.9.9 5.6 4.4" />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20c1-3.7 3.7-5.5 7-5.5s6 1.8 7 5.5" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  calendar: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 10h16M8.5 3v4M15.5 3v4" />
    </>
  ),
  star: <path d="m12 4 2.4 5 5.4.7-4 3.7 1 5.4L12 16.2 7.2 18.8l1-5.4-4-3.7 5.4-.7z" />,
  refresh: <path d="M19 12a7 7 0 1 1-2.1-5M19 4v4h-4" />,
  "wifi-off": <path d="M3 4l18 16M8.5 16.5a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4-2.3M19 12.5a10 10 0 0 0-5.5-2.6M12 20h.01" />,
  chevron: <path d="m9 6 6 6-6 6" />,
};

export function Icon({ name, size = 24, label }: { name: IconName; size?: number; label?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={label ? undefined : true}
      role={label ? "img" : undefined}
      aria-label={label}
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}
