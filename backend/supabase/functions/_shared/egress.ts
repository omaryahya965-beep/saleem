// Outbound destinations chosen by customers (webhooks, Slack/Teams hooks) — C5 SSRF guard (D236).
// The URL must be https on port 443 without credentials, and EVERY address its host resolves to must be public.
// Mirrors public.webhook_url_allowed (checked at save time); this check runs again before every send because DNS can
// change after an endpoint was saved.

const BLOCKED_HOSTS = /^(localhost|metadata|metadata\.google\.internal)$|\.(local|internal|localhost|lan|home|corp)$/i;

function v4(ip: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  return parts.every((n) => n >= 0 && n <= 255) ? parts : null;
}

/** True when `ip` (v4 or v6 literal) is a public unicast address. */
export function isPublicAddress(ip: string): boolean {
  const a = v4(ip);
  if (a) {
    const [x, y] = a as [number, number, number, number];
    if (x === 0 || x === 10 || x === 127 || x >= 224) return false; // this-network, private, loopback, multicast/reserved
    if (x === 100 && y >= 64 && y <= 127) return false; // carrier-grade NAT
    if (x === 169 && y === 254) return false; // link-local, cloud metadata
    if (x === 172 && y >= 16 && y <= 31) return false;
    if (x === 192 && (y === 168 || (y === 0 && a[2] === 0))) return false;
    if (x === 198 && (y === 18 || y === 19)) return false; // benchmarking
    return true;
  }
  const v6 = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (!v6.includes(":")) return false;
  if (v6 === "::" || v6 === "::1") return false;
  if (/^f[cd]/.test(v6)) return false; // unique local fc00::/7
  if (/^fe[89ab]/.test(v6)) return false; // link-local fe80::/10
  if (/^ff/.test(v6)) return false; // multicast
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
  if (mapped) return isPublicAddress(mapped[1]!);
  if (v6.startsWith("::ffff:")) return false;
  return true;
}

export type Resolver = (host: string) => Promise<string[]>;

/** Default resolver: A and AAAA records through Deno's DNS API. */
export const denoResolver: Resolver = async (host) => {
  const out: string[] = [];
  for (const type of ["A", "AAAA"] as const) {
    try {
      out.push(...(await Deno.resolveDns(host, type)));
    } catch {
      // no record of this type
    }
  }
  return out;
};

/** Null when the destination may be called; otherwise the reason (never the resolved addresses). */
export async function destinationProblem(rawUrl: string, resolve: Resolver = denoResolver): Promise<string | null> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return "invalid_url";
  }
  if (url.protocol !== "https:") return "not_https";
  if (url.username || url.password) return "credentials_in_url";
  if (url.port && url.port !== "443") return "port_not_allowed";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (BLOCKED_HOSTS.test(host)) return "private_destination";
  if (v4(host) || host.includes(":")) return isPublicAddress(host) ? null : "private_destination";
  const addresses = await resolve(host).catch(() => []);
  if (!addresses.length) return "dns_failed";
  return addresses.every(isPublicAddress) ? null : "private_destination";
}
