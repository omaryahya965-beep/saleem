// QA round 3: several notifications said only «new notification», showed a raw key or an unfilled {step}.
import { describe, expect, it, vi } from "vitest";
import { notificationText } from "@/components/layout/Notifications";
import { translate } from "@/i18n";
import type { Notification } from "@/lib/api/features";
import { lastThirtyDays, riyadhDate } from "@/lib/api/flows";

// Every kind the database allows (notifications_kind_check) with the payload it is written with.
const title = "إعلان";
const KINDS: [string, object][] = [
  ["check_done", { title, overall_status: "ready" }],
  ["check_failed", { title }],
  ["share_review", { reviewer: "ندى", decision: "approved" }],
  ["review_submitted", { title }],
  ["review_assigned", { title }],
  ["review_escalated", { title }],
  ["review_legal_response", { title }],
  ["comment_mention", { title }],
  ["comment_reply", { title }],
  ["correction_ready", { title }],
  ["claim_review_due", { title }],
  ["claim_expired", { title }],
  ["review_step_open", { title, step: "المراجعة القانونية" }],
  ["review_flow_replaced", { title }],
  ["risk_requested", { title }],
  ["risk_decided", { title, accepted: true }],
  ["partner_access_requested", { link: "وكالة", email: "a@example.test" }],
  ["rereview_due", { title }],
  ["withdrawal_due", { title }],
  ["conditions_submitted", { title }],
  ["condition_returned", { title }],
  ["partner_access_decided", { org_name: "بنك", approved: true }],
  ...["approve", "conditional_approve", "request_changes", "reject", "self_approval"].flatMap(
    (decision): [string, object][] => [
      ["review_decided", { title, decision }],
      ["review_decided", { title, decision, version_no: 2 }],
    ],
  ),
  ["review_decided", { title, decision: "approve", final: true }],
];

describe("what a notification says", () => {
  for (const lang of ["ar", "en"] as const) {
    const t = (k: string, p?: Record<string, string | number>) => translate(lang, k as never, p);
    it(`names its subject and leaves nothing unfilled (${lang})`, () => {
      for (const [kind, payload] of KINDS) {
        const said = notificationText({ kind, payload } as unknown as Notification, t as never);
        const about = `${kind} ${JSON.stringify(payload)}: ${said}`;
        expect(said, about).not.toMatch(/[{}]|—\)|notif|^إشعار جديد$|^New notification$/);
        expect(said, about).toMatch(/إعلان|ندى|وكالة|بنك/);
      }
    });
    it(`a kind it does not know is still a notification (${lang})`, () => {
      expect(notificationText({ kind: "org_invite", payload: {} } as never, t as never)).toBe(
        translate(lang, "notifications.generic"),
      );
    });
  }
});

describe("the last thirty days", () => {
  it("end today in Riyadh, also between midnight and 03:00", () => {
    vi.useFakeTimers({ now: new Date("2026-12-24T22:30:00Z") });
    expect(riyadhDate(new Date())).toBe("2026-12-25");
    expect(lastThirtyDays()).toEqual({ from: "2026-11-25", to: "2026-12-25" });
    vi.useRealTimers();
  });
});
