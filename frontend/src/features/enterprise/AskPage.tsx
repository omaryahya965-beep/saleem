import { useMutation } from "@tanstack/react-query";
import { ArrowUp, BookOpen, Info, MessageCircleQuestion, RotateCcw } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { EmptyState, Page, Skeleton, Spinner, toast } from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import { OrgSelect } from "@/features/libraries/OrgSelect";
import { useOrgPicker } from "@/features/libraries/orgPicker";
import { flagOn } from "@/lib/api/flows";
import { useOrgSettings } from "@/lib/api/promotions";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { MobileActionBar } from "@/components/layout/MobileActionBar";
import { useIsMobile } from "@/features/personal/creator";

interface AskSource {
  kind: string;
  id: string;
  title: string;
  detail: string;
  link: string;
}
interface AskResult {
  answer: string;
  model: boolean;
  limited?: "quota_exceeded" | "demo_quota" | null;
  sources: AskSource[];
}
interface Turn {
  id: number;
  question: string;
  result?: AskResult;
  failed?: boolean;
}

const PERSONAL_EXAMPLES = ["disclose", "mawthooq", "cosmetic", "rewrite", "sponsored"] as const;

/** Sources as the server numbers them ([1], [2] …), with identical sources merged into one card («4، 5»). */
export function groupSources(sources: AskSource[]): { source: AskSource; numbers: number[] }[] {
  const out: { source: AskSource; numbers: number[] }[] = [];
  sources.forEach((s, i) => {
    const same = out.find((o) => o.source.kind === s.kind && o.source.id === s.id);
    if (same) same.numbers.push(i + 1);
    else out.push({ source: s, numbers: [i + 1] });
  });
  return out;
}

/** The answer text with its «[n]» markers rendered as small citation links to the numbered sources. */
function Cited({ text, turn, max }: { text: string; turn: number; max: number }) {
  const parts = text.split(/(\[\d+\])/g);
  return (
    <>
      {parts.map((p, i) => {
        const m = /^\[(\d+)\]$/.exec(p);
        const n = m ? Number(m[1]) : 0;
        if (!m || n < 1 || n > max) return <Fragment key={i}>{p}</Fragment>;
        return (
          <a
            key={i}
            href={`#ask-src-${turn}-${n}`}
            className="mx-0.5 inline-grid h-5 min-w-5 place-items-center rounded-full bg-green-bg px-1 align-[0.15em] text-[11px] leading-none font-bold text-green no-underline hover:bg-green hover:text-white"
            dir="ltr"
          >
            {n}
          </a>
        );
      })}
    </>
  );
}

/**
 * /ask — اسأل سَليم (CREATOR redesign, D249): a calm conversation. Suggested questions to start, each answer with its
 * numbered citations and the sources as readable cards, and a composer that stays at hand. Read-only: it cannot
 * change anything. Organisation mode needs the organisation's ask_saleem feature (unchanged). Personal mode (D211)
 * answers from verified active rules and the user's own advertisements only — never drafts or any organisation's
 * internal policies. The conversation lives in this tab only.
 */
export function AskPage() {
  const { t, lang } = useI18n();
  const picker = useOrgPicker();
  const mobile = useIsMobile();
  const personal = picker.mode === "personal";
  const settings = useOrgSettings(picker.orgId || null);
  const [q, setQ] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  const ask = useMutation({
    mutationFn: async ({ question }: { question: string; id: number }) => {
      const { data, error } = await supabase.functions.invoke("ask", {
        body: { org_id: personal ? null : picker.orgId, question, lang },
      });
      if (error) throw error;
      return data as AskResult;
    },
    onSuccess: (result, { id }) =>
      setTurns((ts) => ts.map((x) => (x.id === id ? { ...x, result } : x))),
    onError: (_e, { id }) => {
      setTurns((ts) => ts.map((x) => (x.id === id ? { ...x, failed: true } : x)));
      toast.error(t("ask.failed"));
    },
  });
  const on = personal
    ? Boolean(picker.personal.data)
    : flagOn(settings.data?.features, "ask_saleem");
  const send = (question = q) => {
    // Item 15: an org user must never ask in the personal scope while the workspace picker resolves.
    if (!picker.ready) return;
    const text = question.trim();
    if (text.length < 3 || ask.isPending) return;
    const id = ++seq.current;
    setTurns((ts) => [...ts, { id, question: text }]);
    setQ("");
    ask.mutate({ question: text, id });
  };
  useEffect(() => {
    if (turns.length) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);
  const display = lang === "ar" ? "font-display" : "tracking-tight";
  const last = turns[turns.length - 1];

  const composer = (
    <form
      className={cn("flex flex-col gap-2", !mobile && "sticky bottom-3 z-10")}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div className="flex items-end gap-2 rounded-[22px] border border-border-strong bg-surface p-2 shadow-[0_16px_36px_-22px_rgb(7_33_26/0.45)] focus-within:border-green">
        <label htmlFor="ask-input" className="sr-only">
          {t("ask.question")}
        </label>
        <textarea
          id="ask-input"
          rows={1}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={t("me.ask.placeholder")}
          dir="auto"
          maxLength={500}
          className="max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 text-base leading-relaxed text-fg outline-none placeholder:text-fg-muted [field-sizing:content]"
        />
        <button
          type="submit"
          disabled={q.trim().length < 3 || ask.isPending || !picker.ready}
          aria-label={t("ask.send")}
          aria-busy={ask.isPending || undefined}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-green text-white transition-colors hover:bg-green-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green disabled:bg-line disabled:text-fg-muted"
          data-testid="ask-send"
        >
          {ask.isPending ? (
            <Spinner className="size-4" />
          ) : (
            <ArrowUp aria-hidden="true" className="size-5" />
          )}
        </button>
      </div>
    </form>
  );
  return (
    <Page narrow className="flex min-h-[calc(100dvh-8rem)] flex-col gap-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-green-bg text-green">
            <MessageCircleQuestion aria-hidden="true" className="size-5" />
          </span>
          <div className="flex flex-col">
            <h1 className={cn("text-2xl font-bold text-ink", display)}>{t("ask.title")}</h1>
            <p className="text-sm text-fg-muted">
              {personal ? t("me.ask.subtitle") : t("ask.subtitle")}
            </p>
          </div>
        </div>
        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => setTurns([])}
            disabled={ask.isPending}
            className="inline-flex items-center gap-1.5 self-start rounded-full border border-border px-3 py-1.5 text-sm text-fg-muted hover:bg-sunken hover:text-ink focus-visible:outline-2 focus-visible:outline-green disabled:opacity-50 sm:self-auto"
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            {t("me.ask.new")}
          </button>
        )}
      </header>
      {!personal && <OrgSelect picker={picker} />}
      {!on ? (
        <EmptyState
          icon={<MessageCircleQuestion />}
          title={t("ask.offTitle")}
          body={t("ask.offBody")}
        />
      ) : (
        <>
          <div className="flex flex-1 flex-col gap-6" aria-live="polite">
            {turns.length === 0 && (
              <div className="flex flex-1 flex-col justify-center gap-5 py-4">
                <div className="flex flex-col gap-1.5">
                  <h2 className={cn("text-xl font-bold text-ink sm:text-2xl", display)}>
                    {t("me.ask.introTitle")}
                  </h2>
                  <p className="max-w-xl leading-relaxed text-fg-muted">{t("me.ask.introBody")}</p>
                </div>
                {personal && (
                  <div className="grid gap-2.5 sm:grid-cols-2" data-testid="ask-examples">
                    {PERSONAL_EXAMPLES.map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => send(t(`personalAsk.example.${k}` as TKey))}
                        className="group flex items-start gap-3 rounded-[16px] border border-border bg-surface p-4 text-start text-sm leading-relaxed text-ink transition-colors hover:border-green/50 hover:bg-green-bg/40 focus-visible:outline-2 focus-visible:outline-green"
                      >
                        <MessageCircleQuestion
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0 text-green"
                        />
                        {t(`personalAsk.example.${k}` as TKey)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {turns.map((turn) => {
              const isLast = turn === last;
              return (
                <div key={turn.id} className="flex flex-col gap-3">
                  <p
                    className="max-w-[85%] self-end rounded-[18px] rounded-ee-[6px] bg-ink px-4 py-2.5 leading-relaxed text-paper"
                    dir="auto"
                  >
                    {turn.question}
                  </p>
                  {turn.result ? (
                    <Answer
                      turn={turn.id}
                      result={turn.result}
                      testId={isLast ? "ask-answer" : undefined}
                    />
                  ) : turn.failed ? (
                    <div className="flex items-center gap-3 self-start rounded-[18px] border border-red/30 bg-red-bg px-4 py-3 text-sm text-red">
                      {t("ask.failed")}
                      <button
                        type="button"
                        className="font-bold underline underline-offset-2"
                        onClick={() => {
                          setTurns((ts) => ts.filter((x) => x.id !== turn.id));
                          send(turn.question);
                        }}
                      >
                        {t("common.retry")}
                      </button>
                    </div>
                  ) : (
                    <div
                      role="status"
                      className="flex w-full max-w-[85%] flex-col gap-3 self-start rounded-[18px] rounded-es-[6px] border border-border bg-surface p-4"
                    >
                      <span className="flex items-center gap-2 text-sm text-fg-muted">
                        <Spinner className="size-4" />
                        {t("me.ask.thinking")}
                      </span>
                      <Skeleton className="h-3 w-11/12" />
                      <Skeleton className="h-3 w-3/4" />
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={endRef} />
          </div>

          {mobile ? <MobileActionBar>{composer}</MobileActionBar> : composer}
          {personal && (
            <p
              className="flex items-start gap-1.5 px-2 text-xs leading-relaxed text-fg-muted"
              data-testid="ask-personal-scope"
            >
              <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              {t("personalAsk.scope")}
            </p>
          )}
        </>
      )}
    </Page>
  );
}

function Answer({ turn, result, testId }: { turn: number; result: AskResult; testId?: string }) {
  const { t } = useI18n();
  const groups = groupSources(result.sources);
  return (
    <article
      className="flex w-full flex-col gap-4 self-start rounded-[18px] rounded-es-[6px] border border-border bg-surface p-4 sm:p-5"
      data-testid={testId}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-full bg-green text-sm font-bold text-white"
        >
          {t("me.ask.mark")}
        </span>
        <p className="min-w-0 flex-1 leading-loose whitespace-pre-line text-ink" dir="auto">
          <Cited text={result.answer} turn={turn} max={result.sources.length} />
        </p>
      </div>
      {groups.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-fg-muted">
            <BookOpen aria-hidden="true" className="size-3.5" />
            {t("me.ask.sources", { n: groups.length })}
          </h3>
          <ol className="grid gap-2 sm:grid-cols-2">
            {groups.map(({ source: s, numbers }) => (
              <li key={numbers.join("-")} id={`ask-src-${turn}-${numbers[0]}`}>
                <SourceCard s={s} numbers={numbers} turn={turn} />
              </li>
            ))}
          </ol>
        </div>
      )}
      {result.limited && (
        <p className="rounded-[12px] bg-amber-bg px-3 py-2 text-sm text-amber-text">
          {t(`personalAsk.limited.${result.limited}` as TKey)}
        </p>
      )}
      <p className="text-xs text-fg-muted">
        {result.model ? t("ask.modelNote") : t("ask.noModelNote")}
      </p>
    </article>
  );
}

function SourceCard({
  s,
  numbers,
  turn,
}: {
  s: AskSource;
  numbers: number[];
  turn: number;
}): ReactNode {
  return (
    <a
      href={s.link}
      className="flex h-full items-start gap-2.5 rounded-[12px] border border-border p-3 text-sm transition-colors hover:border-green/50 hover:bg-green-bg/30 focus-visible:outline-2 focus-visible:outline-green"
    >
      <span className="flex shrink-0 gap-0.5" dir="ltr">
        {numbers.map((n) => (
          <span
            key={n}
            id={n !== numbers[0] ? `ask-src-${turn}-${n}` : undefined}
            className="grid h-5 min-w-5 place-items-center rounded-full bg-sunken px-1 text-[11px] font-bold text-fg-muted"
          >
            {n}
          </span>
        ))}
      </span>
      <span className="min-w-0 leading-snug text-ink" dir="auto">
        {s.title}
      </span>
    </a>
  );
}
