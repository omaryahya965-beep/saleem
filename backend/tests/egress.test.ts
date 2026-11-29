// C5 (D236): webhook destinations — SSRF guard re-checked before every send (DNS is injected; no network).
import { describe, expect, it } from "vitest";
import { destinationProblem, isPublicAddress } from "../supabase/functions/_shared/egress.ts";

const dns = (map: Record<string, string[]>) => async (host: string) => map[host] ?? [];

describe("webhook destination guard", () => {
  it("public addresses pass; private, loopback, link-local, CGNAT, multicast and metadata ranges are refused", () => {
    for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) expect(isPublicAddress(ip), ip).toBe(true);
    for (const ip of ["10.0.0.1", "127.0.0.1", "169.254.169.254", "172.16.5.4", "172.31.255.255", "192.168.1.1", "100.64.0.1", "0.0.0.0", "224.0.0.1", "198.18.0.1", "::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1"])
      expect(isPublicAddress(ip), ip).toBe(false);
  });

  it("refuses non-https, other ports, credentials, internal names and IP literals in private ranges", async () => {
    const r = dns({});
    expect(await destinationProblem("http://hooks.example.com/x", r)).toBe("not_https");
    expect(await destinationProblem("https://hooks.example.com:8443/x", r)).toBe("port_not_allowed");
    expect(await destinationProblem("https://user:pw@hooks.example.com/x", r)).toBe("credentials_in_url");
    expect(await destinationProblem("https://metadata.google.internal/computeMetadata", r)).toBe("private_destination");
    expect(await destinationProblem("https://169.254.169.254/latest/meta-data", r)).toBe("private_destination");
    expect(await destinationProblem("https://[::1]/x", r)).toBe("private_destination");
    expect(await destinationProblem("not a url", r)).toBe("invalid_url");
  });

  it("a public hostname passes only when every resolved address is public (DNS rebinding to a private address is refused)", async () => {
    expect(await destinationProblem("https://hooks.slack.com/services/x", dns({ "hooks.slack.com": ["34.226.36.32"] }))).toBeNull();
    expect(await destinationProblem("https://evil.example.com/x", dns({ "evil.example.com": ["34.226.36.32", "10.0.0.7"] }))).toBe("private_destination");
    expect(await destinationProblem("https://nowhere.example.com/x", dns({}))).toBe("dns_failed");
  });
});
