import { defineConfig } from "tsup";

export default defineConfig([
  {
    // CLI and server. Internal @hat/* packages are private and bundled.
    entry: ["src/bin.ts"],
    format: ["esm"],
    platform: "node",
    target: "node22",
    clean: true,
    noExternal: [/^@hat\//],
  },
  {
    // Hook bundle: fully self-contained so it can be copied to ~/.hat/bin (ADR 0015).
    entry: { hook: "src/hook.ts" },
    format: ["cjs"],
    platform: "node",
    target: "node22",
    noExternal: [/.*/],
    minify: true,
    treeshake: true,
  },
]);
