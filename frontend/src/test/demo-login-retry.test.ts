// Visitors who open the same demo role at the same moment cancel each other's one-time token (Auth keeps one per
// account). A cancelled token is asked for again; a real refusal is not repeated.
import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
const verifyOtp = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({
  supabase: { functions: { invoke }, auth: { verifyOtp } },
}));
import { signInAsPersona } from "@/lib/api/auth";

const cancelled = {
  error: { code: "otp_expired", message: "Email link is invalid or has expired" },
};

describe("demo sign-in", () => {
  beforeEach(() => {
    invoke.mockReset().mockResolvedValue({
      data: { token_hash: "t", persona: "owner" },
      error: null,
    });
    verifyOtp.mockReset();
    vi.spyOn(Math, "random").mockReturnValue(0); // no waiting between attempts
  });

  it("asks for a new token when another visitor's sign-in cancelled it", async () => {
    verifyOtp.mockResolvedValueOnce(cancelled).mockResolvedValueOnce(cancelled);
    verifyOtp.mockResolvedValue({ error: null });
    await expect(signInAsPersona("owner")).resolves.toBeUndefined();
    expect(invoke).toHaveBeenCalledTimes(3);
  });

  it("gives up after five attempts", async () => {
    verifyOtp.mockResolvedValue(cancelled);
    await expect(signInAsPersona("owner")).rejects.toMatchObject({ code: "otp_expired" });
    expect(invoke).toHaveBeenCalledTimes(5);
  });

  it("does not repeat any other refusal", async () => {
    verifyOtp.mockResolvedValue({ error: { code: "over_request_rate_limit" } });
    await expect(signInAsPersona("owner")).rejects.toMatchObject({
      code: "over_request_rate_limit",
    });
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});
