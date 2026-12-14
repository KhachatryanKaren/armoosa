/** Two stops joined by a road. */
export function RouteMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className}>
      <circle cx="6" cy="5" r="2.75" strokeWidth="2.25" />
      <path
        d="M6 8v4.5a3.5 3.5 0 0 0 3.5 3.5H14a3 3 0 0 1 3 3"
        strokeWidth="2.25"
        strokeLinecap="round"
      />
      <circle cx="17.5" cy="19.5" r="2.5" fill="currentColor" strokeWidth="1" />
    </svg>
  );
}
