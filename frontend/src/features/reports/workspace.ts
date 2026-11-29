// The advertisement-workspace context a report is rendered in (organisation review, D177), and which side the
// caller answers findings on. Mirrors respond_finding: the server decides; this only chooses which buttons to show.
import type { Promotion, VersionSummary } from "@/lib/api/promotions";

export interface WorkspaceContext {
  promotion: Promotion;
  version: VersionSummary;
  isLatest: boolean;
  orgRole: string | null;
  userId: string | null;
  isOwner: boolean;
}

const UPLOADER_STATUSES = new Set([
  "draft",
  "changes_requested",
  "rejected",
  "conditionally_approved",
  "pending_review",
  "in_review",
]);
const REVIEWER_STATUSES = new Set(["in_review", "escalated", "conditionally_approved"]);

export function responderSide(ws: WorkspaceContext): "uploader" | "reviewer" | null {
  const p = ws.promotion;
  if (!ws.isLatest || p.is_demo || !p.org_id) return null;
  const role = ws.orgRole ?? "";
  const uploadedIt = Boolean(ws.userId && ws.version.user_id === ws.userId);
  const reviewer =
    ["owner", "admin", "reviewer", "compliance_lead"].includes(role) &&
    !uploadedIt &&
    (role !== "reviewer" || p.assigned_reviewer_id === ws.userId) &&
    REVIEWER_STATUSES.has(p.review_status);
  if (reviewer) return "reviewer";
  const uploader =
    (ws.isOwner || uploadedIt || ["owner", "admin", "creator"].includes(role)) &&
    UPLOADER_STATUSES.has(p.review_status);
  return uploader ? "uploader" : null;
}

/** Who may change the advertisement (fix it, upload a corrected version): never a reviewer or viewer. */
export function canChangeAd(ws: WorkspaceContext | null, isOwner: boolean): boolean {
  if (!ws) return isOwner;
  if (!ws.isLatest || ws.promotion.is_demo) return false;
  if (!ws.promotion.org_id) return ws.isOwner;
  return ws.isOwner || ["owner", "admin", "creator"].includes(ws.orgRole ?? "");
}
