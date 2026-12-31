export default function Arrow({
  direction = 'right',
}: {
  direction?: 'right' | 'up-right' | 'down-right';
}) {
  const paths = {
    right: 'M4 12h16m-6-6 6 6-6 6',
    'up-right': 'M4 20 20 4M4 4h16v16',
    'down-right': 'M4 4 20 20M4 20h16V4',
  };

  return (
    <svg
      className="journal-arrow"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={paths[direction]}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
