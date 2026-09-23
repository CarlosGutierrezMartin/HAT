// Copies the built dashboard into dist/web so the single published package serves it.
import { cpSync, existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "..", "web", "dist");
const target = join(root, "dist", "web");
rmSync(target, { recursive: true, force: true });
if (existsSync(source)) {
  cpSync(source, target, { recursive: true });
} else {
  console.warn("@hat/web is not built; the dashboard will be missing from dist/web");
}
