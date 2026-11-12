/** Icons the shell draws itself, with the same 1.8 stroke as the lucide icons next to them. */

const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  focusable: false as const,
};

/** A pitch seen from above. */
export function PitchIcon({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg {...base} width={size} height={size} className={className}>
      <rect x="3" y="4.5" width="18" height="15" rx="2" />
      <path d="M12 4.5v15" />
      <circle cx="12" cy="12" r="2.4" />
    </svg>
  );
}

/** "Live": a dot between two pairs of waves. */
export function LiveIcon({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg {...base} width={size} height={size} className={className}>
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <path d="M8.1 8.4a5.2 5.2 0 0 0 0 7.2M15.9 8.4a5.2 5.2 0 0 1 0 7.2" />
    </svg>
  );
}

/** A goal seen from the front: posts, crossbar and net. */
export function GoalNetIcon({ className }: { className?: string; strokeWidth?: number }) {
  return (
    <svg {...base} width={18} height={18} className={className}>
      <path d="M3 19V6h18v13M3 11h18M3 15.5h18M8 6v13M12 6v13M16 6v13" />
    </svg>
  );
}

/** Half-time: a disc with one half filled. */
export function HalfTimeIcon({ className }: { className?: string; strokeWidth?: number }) {
  return (
    <svg {...base} width={18} height={18} className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" />
    </svg>
  );
}
