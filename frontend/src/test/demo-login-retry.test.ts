// Visitors who open the same demo role at the same moment cancel each other's one-time token (Auth keeps one per
// account). A cancelled token is asked for again; a real refusal is not repeated.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.fn<typeof fetch>();
const verifyOtp = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({
  supabase: { auth: { verifyOtp } },
}));
import { signInAsPersona, wakeSignIn } from "@/lib/api/auth";

const cancelled = {
  error: { code: "otp_expired", message: "Email link is invalid or has expired" },
};

describe("demo sign-in", () => {
  beforeEach(() => {
    request.mockReset().mockImplementation(async () => Response.json({ token_hash: "t" }));
    vi.stubGlobal("fetch", request);
    verifyOtp.mockReset();
    vi.spyOn(Math, "random").mockReturnValue(0); // no waiting between attempts
  });

  afterEach(() => vi.unstubAllGlobals());

  it("asks for a new token when another visitor's sign-in cancelled it", async () => {
    verifyOtp.mockResolvedValueOnce(cancelled).mockResolvedValueOnce(cancelled);
    verifyOtp.mockResolvedValue({ error: null });
    await expect(signInAsPersona("owner")).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("gives up after five attempts", async () => {
    verifyOtp.mockResolvedValue(cancelled);
    await expect(signInAsPersona("owner")).rejects.toMatchObject({ code: "otp_expired" });
    expect(request).toHaveBeenCalledTimes(5);
  });

  it("does not repeat any other refusal", async () => {
    verifyOtp.mockResolvedValue({ error: { code: "over_request_rate_limit" } });
    await expect(signInAsPersona("owner")).rejects.toMatchObject({
      code: "over_request_rate_limit",
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("asks with a request that needs no permission from the browser first (CORS «simple request»)", async () => {
    verifyOtp.mockResolvedValue({ error: null });
    await signInAsPersona("owner");
    const [url, init] = request.mock.calls[0]!;
    expect(String(url)).toMatch(/\/functions\/v1\/demo-login(\?forceFunctionRegion=[\w-]+)?$/);
    // Any header of ours, or a JSON content type, would bring the permission request back.
    expect(init?.headers).toBeUndefined();
    expect(init?.method).toBe("POST");
    expect(new Request("http://x.test", init).headers.get("content-type")).toMatch(/^text\/plain/);
    expect(verifyOtp).toHaveBeenCalledWith({ type: "magiclink", token_hash: "t" });
  });

  it("passes on the server's refusal and does not ask again", async () => {
    request.mockResolvedValue(Response.json({ error: "rate_limited" }, { status: 429 }));
    await expect(signInAsPersona("owner")).rejects.toThrow("rate_limited");
    request.mockResolvedValue(new Response("<html>", { status: 502 }));
    await expect(signInAsPersona("owner")).rejects.toThrow("demo_failed");
    expect(request).toHaveBeenCalledTimes(2);
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("opening the sign-in page wakes both services once, without asking for a session", async () => {
    wakeSignIn();
    wakeSignIn();
    expect(
      request.mock.calls.map(([url, init]) => [new URL(String(url)).pathname, init?.method]),
    ).toEqual([
      ["/functions/v1/demo-login", "OPTIONS"],
      ["/auth/v1/settings", undefined],
    ]);
    expect(verifyOtp).not.toHaveBeenCalled();
  });
});
