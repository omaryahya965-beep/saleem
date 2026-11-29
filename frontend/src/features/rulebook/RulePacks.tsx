// Rule packs as read-only information (organisation rulebook, secondary area) and the platform-admin review-state
// window. D217: every analysis considers every pack and never includes drafts, so the former per-organisation pack
// switches and the «include drafts» option had no effect on the server and are gone.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Badge, Button, Dialog, Field, Input, Select, Textarea, toast } from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import type { Rule } from "@/lib/api/data";
import { dbErrorCode } from "@/lib/api/promotions";
import { setRuleReviewState, type RulePack } from "@/lib/api/rules";
import { coverageBucket, isEvaluated } from "@/lib/rules/status";
import type { RuleView } from "./enrich";
import { useLabels } from "./parts";

export function PackOverview({ packs, rules }: { packs: RulePack[]; rules: RuleView[] }) {
  const { t, lang } = useI18n();
  const label = useLabels();
  const rows = packs
    .map((p) => {
      const inPack = rules.filter((r) => r.pack === p.code);
      return {
        pack: p,
        total: inPack.length,
        evaluated: inPack.filter((r) => isEvaluated(r.status)).length,
        notApplied: inPack.filter((r) => coverageBucket(r.status) === "notApplied").length,
      };
    })
    .filter((r) => r.total > 0);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-fg-muted">{t("rb.packs.body")}</p>
      <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
        {rows.map(({ pack, total, evaluated, notApplied }) => (
          <li
            key={pack.code}
            className="flex flex-col gap-1.5 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
            data-testid={`pack-${pack.code}`}
          >
            <div className="flex min-w-0 flex-col">
              <span className="font-medium text-fg" dir="auto">
                {lang === "en" ? pack.name_en : pack.name_ar}
              </span>
              <span className="text-xs text-fg-muted">{label.authority(pack.authority)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={evaluated ? "green" : "outline"}>
                {t("rb.packs.evaluated", { n: evaluated })}
              </Badge>
              {notApplied > 0 && <Badge>{t("rb.packs.notApplied", { n: notApplied })}</Badge>}
              <Badge variant="outline">{t("rb.packs.total", { n: total })}</Badge>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

const REVIEW_STATES = ["draft", "legal_review", "advisory", "active", "archived"] as const;

/** Platform admins only (the RPC re-checks): change a rule's review state with a reason. */
export function ReviewStateDialog({ rule, onClose }: { rule: Rule; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [state, setState] = useState(rule.review_state);
  const [reason, setReason] = useState("");
  const [official, setOfficial] = useState(rule.official_text_ar ?? "");
  const [reviewer, setReviewer] = useState("");
  const save = useMutation({
    mutationFn: () =>
      setRuleReviewState({ rule: rule.id, state, reason, officialText: official, reviewer }),
    onSuccess: () => {
      toast.success(t("rb.admin.saved"));
      void qc.invalidateQueries({ queryKey: ["rulebook"] });
      onClose();
    },
    onError: (e) => toast.error(t(`rb.admin.errors.${dbErrorCode(e) ?? "forbidden"}` as TKey)),
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`${t("rb.admin.changeState")} · ${rule.code}`}
      description={t("rb.admin.guard")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("rb.admin.cancel")}
          </Button>
          <Button loading={save.isPending} onClick={() => save.mutate()}>
            {t("rb.admin.save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t("rb.admin.reviewState")}>
          <Select value={state} onChange={(e) => setState(e.target.value)}>
            {REVIEW_STATES.map((s) => (
              <option key={s} value={s}>
                {t(`rb.admin.state.${s}` as TKey)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("rb.admin.reason")}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} dir="auto" />
        </Field>
        {state === "active" && (
          <>
            <Field label={t("rb.admin.officialText")}>
              <Textarea
                rows={4}
                value={official}
                onChange={(e) => setOfficial(e.target.value)}
                dir="rtl"
              />
            </Field>
            <Field label={t("rb.admin.reviewer")}>
              <Input value={reviewer} onChange={(e) => setReviewer(e.target.value)} dir="auto" />
            </Field>
          </>
        )}
      </div>
    </Dialog>
  );
}
