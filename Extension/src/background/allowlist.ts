// Site allowlist matching.
//
// Users configure patterns in Options, e.g.:
//   - `https://anikoto.*/*`       (matches any TLD: anikoto.to, anikoto.bz, sub.anikoto.tv)
//   - `https://*.example.com/*`   (matches example.com and any subdomain)
//   - `http://localhost:8765/*`   (exact host + port)
//   - `anikoto.to` or `anikoto.*` (shorthand without scheme/path -> http(s) + any path)

interface CompiledPattern {
  scheme: "http" | "https" | "*";
  hostRegex: RegExp;
  port: string | null;
  pathRegex: RegExp;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function wildcardToRegex(pattern: string): RegExp {
  const escaped = pattern.split("*").map(escapeRegex).join(".*");
  return new RegExp(`^${escaped}$`, "i");
}

export function compileAllowlistPattern(raw: string): CompiledPattern | null {
  const trimmed = (raw || "").trim();
  if (!trimmed) return null;

  let scheme: "http" | "https" | "*" = "*";
  let rest = trimmed;

  const schemeMatch = rest.match(/^(https?|\*):\/\//i);
  if (schemeMatch) {
    const s = schemeMatch[1].toLowerCase();
    scheme = s === "http" || s === "https" ? s : "*";
    rest = rest.slice(schemeMatch[0].length);
  }

  const slashIdx = rest.indexOf("/");
  const hostPort = slashIdx === -1 ? rest : rest.slice(0, slashIdx);
  const pathPart = slashIdx === -1 ? "/*" : rest.slice(slashIdx);

  if (!hostPort) return null;

  let host = hostPort;
  let port: string | null = null;
  const colonIdx = hostPort.lastIndexOf(":");
  if (colonIdx !== -1) {
    const maybePort = hostPort.slice(colonIdx + 1);
    if (/^\d+$/.test(maybePort) || maybePort === "*") {
      host = hostPort.slice(0, colonIdx);
      port = maybePort === "*" ? null : maybePort;
    }
  }
  if (!host || host === "*") return null; // Reject overly broad "*" catch-all; require a concrete domain.

  let hostRegex: RegExp;
  if (host.startsWith("*.")) {
    const tail = host.slice(2).split("*").map(escapeRegex).join("[a-z0-9.-]+");
    hostRegex = new RegExp(`^(?:[a-z0-9-]+\\.)*${tail}$`, "i");
  } else {
    // Allow optional `www.` or subdomains when user writes `anikoto.*`
    const body = host.split("*").map(escapeRegex).join("[a-z0-9.-]+");
    hostRegex = new RegExp(`^(?:[a-z0-9-]+\\.)?${body}$`, "i");
  }

  return {
    scheme,
    hostRegex,
    port,
    pathRegex: wildcardToRegex(pathPart),
  };
}

export function isUrlAllowed(rawUrl: string | null | undefined, patterns: readonly string[]): boolean {
  if (!rawUrl || !patterns.length) return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  const proto = parsed.protocol.replace(":", "").toLowerCase();
  if (proto !== "http" && proto !== "https") return false;

  const pathWithQuery = `${parsed.pathname}${parsed.search}`;

  for (const raw of patterns) {
    const compiled = compileAllowlistPattern(raw);
    if (!compiled) continue;
    if (compiled.scheme !== "*" && compiled.scheme !== proto) continue;
    if (compiled.port !== null && parsed.port !== compiled.port) continue;
    if (!compiled.hostRegex.test(parsed.hostname)) continue;
    if (compiled.pathRegex.test(parsed.pathname) || compiled.pathRegex.test(pathWithQuery)) {
      return true;
    }
  }
  return false;
}
