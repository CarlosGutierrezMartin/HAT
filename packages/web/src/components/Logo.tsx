/**
 * The HAT hard hat drawn in ASCII (ADR 0031), decorative next to the product
 * name. `small` fits the header bar; `large` is for empty states.
 */
const SMALL = String.raw`  _.--._
 /  ||  \
(___||___)`;

const LARGE = String.raw`        _.-----._
      .'  |   |  '.
     /    |   |    \
    |     |   |     |
  __|_____|___|_____|__
 (_____________________)`;

export function Logo({ size = "small" }: { size?: "small" | "large" }) {
  return (
    <pre
      aria-hidden="true"
      className="ascii-hat"
      style={{ fontSize: size === "small" ? "0.625rem" : "0.75rem" }}
    >
      {size === "small" ? SMALL : LARGE}
    </pre>
  );
}
