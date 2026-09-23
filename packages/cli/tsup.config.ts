import { defineConfig } from "tsup";

// Internal @hat/* packages are private and bundled into the single published CLI.
export default defineConfig({
  entry: ["src/bin.ts"],
  format: ["esm"],
  platform: "node",
  target: "node22",
  clean: true,
  noExternal: [/^@hat\//],
});
