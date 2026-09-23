import { describe, expect, it } from "vitest";
import { REDACTED, redact, redactString } from "./redact.ts";

// Fake secrets are assembled at run time so this file never contains a string
// that secret scanners (or GitHub push protection) would flag.
const rep = (chars: string, n: number) => chars.repeat(Math.ceil(n / chars.length)).slice(0, n);
const FAKE = {
  anthropic: `${"sk-ant-"}api03-${rep("aB3_", 93)}AA`,
  openaiLegacy: `${"sk-"}${rep("aB3", 20)}${"T3Blbk"}FJ${rep("xY9", 20)}`,
  github: `${"gh"}p_${rep("Ab1", 36)}`,
  githubFine: `${"github"}_pat_${rep("A1_", 82)}`,
  aws: `${"AK"}IA${rep("ABCDEFGHIJ234567", 16)}`,
  gcp: `${"AI"}za${rep("Ab1-_", 35)}`,
  slack: `${"xo"}xb-1234567890-1234567890-${rep("aB3", 24)}`,
  stripe: `${"sk"}_live_${rep("aB3", 24)}`,
  npm: `${"np"}m_${rep("ab1", 36)}`,
  jwt: `${"ey"}${rep("Ab1", 20)}.${"ey"}${rep("Cd2", 20)}.${rep("Ef3", 20)}`,
  pem: `-----BEGIN ${"RSA"} PRIVATE KEY-----\n${rep("MIIE", 80)}\n-----END RSA PRIVATE KEY-----`,
};

describe("redactString", () => {
  it.each(Object.entries(FAKE))("redacts a %s secret", (_name, secret) => {
    const { value, count } = redactString(`before ${secret} after`);
    expect(value).not.toContain(secret);
    expect(value).toMatch(/^before \[REDACTED:[a-z0-9-]+\] after$/);
    expect(count).toBe(1);
  });

  it("keeps the header name and scheme context for Authorization headers", () => {
    const { value } = redactString('curl -H "Authorization: Bearer abc.def.ghi" https://x');
    expect(value).toBe('curl -H "Authorization: [REDACTED:authorization-header]" https://x');
  });

  it("removes credentials from URLs", () => {
    const { value } = redactString("git clone https://user:hunter2@example.com/repo.git");
    expect(value).toBe("git clone https://[REDACTED:url-credentials]@example.com/repo.git");
  });

  it("keeps variable names but hides sensitive values", () => {
    const { value } = redactString("DB_PASSWORD=hunter2 API_KEY='x y' PATH=/usr/bin npm test");
    expect(value).toBe(
      "DB_PASSWORD=[REDACTED:env-assignment] API_KEY=[REDACTED:env-assignment] PATH=/usr/bin npm test",
    );
  });

  it("leaves ordinary text alone", () => {
    const text = "npm test -- --run src/tokens.test.ts && git push origin main";
    expect(redactString(text)).toEqual({ value: text, count: 0 });
  });
});

describe("redact", () => {
  it("walks nested structures and redacts sensitive keys", () => {
    const input = {
      tool_input: {
        command: `export GITHUB_TOKEN=${FAKE.github}`,
        headers: { Authorization: "x" },
      },
      password: "hunter2",
      input_tokens: 1200,
      list: [FAKE.npm, "ok"],
    };
    const { value, count } = redact(input);
    expect(value).toEqual({
      tool_input: {
        command: "export GITHUB_TOKEN=[REDACTED:github-token]",
        headers: { Authorization: REDACTED },
      },
      password: REDACTED,
      input_tokens: 1200,
      list: ["[REDACTED:npm-token]", "ok"],
    });
    expect(count).toBe(4);
    expect(input.password).toBe("hunter2");
  });
});
