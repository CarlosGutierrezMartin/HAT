// Copies the built dashboard into dist/web so the single published package serves
// it, and the standalone export verifier into dist/.
import { copyFileSync, cpSync, existsSync, rmSync } from "node:fs";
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
copyFileSync(join(root, "scripts", "verify-export.mjs"), join(root, "dist", "verify-export.mjs"));
