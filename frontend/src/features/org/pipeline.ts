// Where an organisation's advertisements stand, grouped into the stages a business reads (D249 org home). Pure: counts
// come from workspace_overview.by_status (server-counted) or from the caller's own rows; nothing is estimated.
export type Stage = "draft" | "review" | "changes" | "approved" | "rejected" | "other";

const STAGES: { stage: Stage; statuses: string[] }[] = [
  { stage: "draft", statuses: ["draft"] },
  { stage: "review", statuses: ["pending_review", "in_review", "escalated", "reviewing_risk"] },
  { stage: "changes", statuses: ["changes_requested"] },
  { stage: "approved", statuses: ["approved", "conditionally_approved"] },
  { stage: "rejected", statuses: ["rejected"] },
];

export interface StageCount {
  stage: Stage;
  n: number;
  /** The list filter that shows exactly these ads (only when they all share one status). */
  status: string | null;
}

export function pipeline(byStatus: Record<string, number>): StageCount[] {
  const known = new Set(STAGES.flatMap((s) => s.statuses));
  const count = (statuses: string[]) => statuses.reduce((n, s) => n + (byStatus[s] ?? 0), 0);
  const single = (statuses: string[]) => {
    const present = statuses.filter((s) => (byStatus[s] ?? 0) > 0);
    return present.length === 1 ? present[0]! : null;
  };
  const other = Object.keys(byStatus).filter((s) => !known.has(s));
  return [
    ...STAGES.map(({ stage, statuses }) => ({
      stage,
      n: count(statuses),
      status: single(statuses),
    })),
    { stage: "other" as const, n: count(other), status: single(other) },
  ];
}
