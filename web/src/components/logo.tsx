/** A strip of six tablets. The first one to take is filled. */
export function Logo() {
  return (
    <svg width="24" height="28" viewBox="0 0 24 28" aria-hidden="true" focusable="false">
      <rect width="24" height="28" rx="4" fill="var(--accent)" />
      {[7, 14, 21].flatMap((y) =>
        [8, 16].map((x) => (
          <circle
            key={`${x} ${y}`}
            cx={x}
            cy={y}
            r="2.6"
            fill="#ffffff"
            fillOpacity={x === 8 && y === 7 ? 1 : 0.4}
          />
        )),
      )}
    </svg>
  );
}
