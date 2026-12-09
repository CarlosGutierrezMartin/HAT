/**
 * Decorative ASCII glyph (ADR 0031): the terminal-style replacement for icons.
 * Glyphs are symbols, not words, so they are not translated; they are always
 * hidden from assistive technology and paired with visible or sr-only text.
 */
export function Glyph({
  char,
  className,
  style,
}: {
  char: string;
  className?: string | undefined;
  style?: React.CSSProperties | undefined;
}) {
  return (
    <span aria-hidden="true" className={`glyph ${className ?? ""}`} style={style}>
      {char}
    </span>
  );
}

/** `[+]` when collapsed, `[-]` when expanded; put inside a `group` trigger. */
export function DisclosureGlyph() {
  return (
    <>
      <Glyph char="[+]" className="group-aria-expanded:hidden" />
      <Glyph char="[-]" className="hidden group-aria-expanded:inline" />
    </>
  );
}
