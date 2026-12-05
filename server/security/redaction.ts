const SENSITIVE_PATTERNS: RegExp[] = [
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{22,})\b/g,
  /\bsk_live_[0-9a-zA-Z]{16,}\b/g,
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g,
  /(["']?(?:api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|password|passwd|secret|private[_-]?key)["']?\s*[:=]\s*["']?)[^\s"',;]+/gi,
  /((?:postgres|postgresql|mysql|mongodb(?:\+srv)?):\/\/)[^:\s/@]+:[^@\s/]+@/gi,
];

export function redactSensitiveText(value: string): string {
  return SENSITIVE_PATTERNS.reduce((text, pattern) => text.replace(pattern, (match, prefix) =>
    typeof prefix === 'string' ? prefix + '[REDACTED]' : '[REDACTED]'
  ), value);
}
