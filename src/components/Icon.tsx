const paths = {
  speaker: ['m10 5-5 4H2v6h3l5 4V5Z', 'M14 8a5 5 0 0 1 0 8m3-11a9 9 0 0 1 0 14'],
  bulb: ['M9 18h6m-5 3h4M8 14a6 6 0 1 1 8 0c-1 1-1 2-1 3H9c0-1 0-2-1-3Z'],
  replace: ['M12 6h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7', 'M3 12h13m-4-4 4 4-4 4'],
  close: ['m6 6 12 12M18 6 6 18'],
  trash: ['M4 7h16M9 7V4h6v3', 'M6 7l1 13h10l1-13M10 11v5m4-5v5'],
  flag: ['M5 21V4m0 1h14l-3 4 3 4H5'],
  headphones: [
    'M4 13v-2a8 8 0 0 1 16 0v2M4 12h3v8H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2Zm16 0h-3v8h3a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2Z',
  ],
};
export type IconName = keyof typeof paths;
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name].map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
