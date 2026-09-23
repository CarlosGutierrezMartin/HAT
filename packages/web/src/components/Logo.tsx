/** Provisional hard-hat mark (assets/brand/logo.svg), decorative next to the product name. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" width={size} height={size}>
      <g stroke="currentColor" strokeWidth="3" strokeLinejoin="round">
        <path d="M12 42a20 20 0 0 1 40 0z" fill="var(--brand)" />
        <path d="M6 42h52v6H6z" fill="var(--brand)" />
        <path d="M28 22h8v20h-8z" fill="color-mix(in srgb, var(--brand) 70%, white)" />
      </g>
    </svg>
  );
}
