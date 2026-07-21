import type { SensitiveDataFinding } from "./types";

const SENSITIVE_PATTERNS: Array<{
  type: SensitiveDataFinding["type"];
  regex: RegExp;
  message: string;
}> = [
  {
    type: "email",
    regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
    message: "Narration appears to contain an email address."
  },
  {
    type: "ssn",
    regex: /\b\d{3}-\d{2}-\d{4}\b/,
    message: "Narration appears to contain a Social Security number."
  },
  {
    type: "phone",
    regex: /\b(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/,
    message: "Narration appears to contain a phone number."
  },
  {
    type: "account_number",
    regex:
      /\b(?:account|acct|policy|routing|tax id|tin|client id)\D{0,24}\d{4,}\b/i,
    message: "Narration appears to contain an account or client identifier."
  },
  {
    type: "long_number",
    regex: /\b\d{8,}\b/,
    message: "Narration appears to contain a long numeric identifier."
  }
];

export function detectSensitiveNarration(
  text: string
): SensitiveDataFinding[] {
  const findings: SensitiveDataFinding[] = [];

  for (const pattern of SENSITIVE_PATTERNS) {
    if (pattern.regex.test(text)) {
      findings.push({
        type: pattern.type,
        message: pattern.message
      });
    }
  }

  return findings;
}
