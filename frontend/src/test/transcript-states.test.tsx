// VIDEO bug (owner, 2026-11-29): a video full of Arabic speech showed «لا يوجد كلام في المقطع». The report now reads
// the run's transcription state, renders the full transcript (RTL, timestamps that seek, unclear words marked) and
// never says «no speech» unless the analysis established it.
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TranscriptPanel, TranscriptStatusNote } from "@/features/reports/MediaPanel";
import { isTestModeRun, transcriptionView } from "@/features/reports/transcription";
import { formatClock, I18nProvider } from "@/i18n";

const NO_SPEECH = "لا يوجد كلام في المقطع";

describe("transcriptionView", () => {
  it("the owner's case: a test-engine run with an empty transcript is «not performed (test mode)», not «no speech»", () => {
    const run = {
      audio_mode: "music_no_speech",
      asr_provider: "test",
      llm_provider: "test",
      step_outputs: {},
    };
    expect(transcriptionView("video", run, [])).toEqual({
      state: "not_performed_test_mode",
      assessed: false,
      testMode: true,
      reason: null,
    });
    expect(isTestModeRun(run)).toBe(true);
  });

  it("reads the stored state; a stored transcript always counts as assessed", () => {
    const run = (status: string, extra: Record<string, unknown> = {}) => ({
      llm_provider: "gemini",
      step_outputs: { transcription: { status, ...extra } },
    });
    expect(
      transcriptionView(
        "video",
        run("provider_failed", { assessed: false, reason: "provider_down" }),
        [],
      ),
    ).toMatchObject({ state: "provider_failed", assessed: false, reason: "provider_down" });
    expect(
      transcriptionView(
        "video",
        run("requires_review", { assessed: false, reason: "no_speech_unconfirmed" }),
        [],
      ),
    ).toMatchObject({ assessed: false });
    expect(transcriptionView("video", run("no_speech", { assessed: true }), [])).toMatchObject({
      state: "no_speech",
      assessed: true,
      testMode: false,
    });
    expect(
      transcriptionView("video", run("provider_failed", { assessed: false }), [{ start: 0 }]),
    ).toMatchObject({ assessed: true });
    expect(transcriptionView("image", run("completed"), [])).toBeNull();
  });

  it("older runs: transcript → completed; transcription_failed → provider failed; music_no_speech → no speech (flagged legacy)", () => {
    expect(
      transcriptionView("video", { audio_mode: "speech", step_outputs: {} }, [
        { start: 0, uncertain: true },
      ]),
    ).toMatchObject({ state: "requires_review", assessed: true });
    expect(
      transcriptionView("video", { step_outputs: { transcription_failed: true } }, []),
    ).toMatchObject({ state: "provider_failed", assessed: false });
    expect(
      transcriptionView(
        "video",
        { audio_mode: "music_no_speech", asr_provider: "openai", step_outputs: {} },
        [],
      ),
    ).toMatchObject({ state: "no_speech", reason: "legacy" });
    expect(transcriptionView("video", null, [])).toMatchObject({
      state: "unknown",
      assessed: false,
    });
  });
});

function renderAr(node: React.ReactNode) {
  return render(<I18nProvider initialLang="ar">{node}</I18nProvider>);
}

describe("TranscriptPanel", () => {
  const segments = [
    { start: 0, end: 2.4, text: "إعلان مدفوع بالتعاون مع متجر نخلة" },
    { start: 65.2, end: 68, text: "هذا الشاي يعالج السكري نهائياً", uncertain: true },
  ];

  it("shows the full Arabic transcript, right to left, open, with timestamps that seek the video", () => {
    const onSeek = vi.fn();
    renderAr(
      <TranscriptPanel
        segments={segments}
        time={0}
        onSeek={onSeek}
        view={{ state: "requires_review", assessed: true, testMode: false, reason: null }}
      />,
    );
    expect(screen.getByTestId("transcript-panel")).toHaveAttribute("open");
    const list = screen.getByRole("list");
    expect(list).toHaveAttribute("dir", "rtl");
    expect(list).toHaveTextContent("إعلان مدفوع بالتعاون مع متجر نخلة");
    expect(screen.getByText(formatClock(65.2))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /يعالج السكري/ }));
    expect(onSeek).toHaveBeenCalledWith(65.2);
    expect(screen.queryByText(NO_SPEECH)).toBeNull();
  });

  it("marks unclear speech", () => {
    renderAr(<TranscriptPanel segments={segments} time={0} onSeek={() => {}} />);
    const items = screen.getAllByRole("listitem");
    expect(items[1]).toHaveAttribute("data-uncertain", "true");
    expect(items[1]).toHaveTextContent("غير واضح");
    expect(items[0]).not.toHaveAttribute("data-uncertain");
  });

  it.each([
    ["not_performed_test_mode", "لم يُفرَّغ الكلام (وضع الاختبار)"],
    ["provider_failed", "تعذّر تفريغ الكلام"],
    ["audio_missing", "الملف الصوتي غير متاح للتحليل"],
    ["extraction_failed", "تعذّر استخراج الصوت من المقطع"],
    ["requires_review", "الكلام يحتاج إلى مراجعة بشرية"],
  ] as const)("empty transcript in state %s never says «no speech»", (state, text) => {
    renderAr(
      <TranscriptPanel
        segments={[]}
        time={0}
        onSeek={() => {}}
        view={{ state, assessed: false, testMode: false, reason: null }}
      />,
    );
    expect(screen.getByTestId("transcript-empty")).toHaveTextContent(text);
    expect(screen.queryByText(NO_SPEECH, { exact: false })).toBeNull();
  });

  it("«no speech» only when the analysis established it", () => {
    renderAr(
      <TranscriptPanel
        segments={[]}
        time={0}
        onSeek={() => {}}
        view={{ state: "no_speech", assessed: true, testMode: false, reason: null }}
      />,
    );
    expect(screen.getByTestId("transcript-empty")).toHaveTextContent(NO_SPEECH);
  });
});

describe("TranscriptStatusNote", () => {
  it("test mode explains that the audio was never sent and speech rules were not assessed", () => {
    renderAr(
      <TranscriptStatusNote
        view={{ state: "not_performed_test_mode", assessed: false, testMode: true, reason: null }}
      />,
    );
    const note = screen.getByTestId("transcript-status");
    expect(note).toHaveTextContent("وضع الاختبار");
    expect(note).toHaveTextContent("لم تُقيَّم");
    expect(note).not.toHaveTextContent(NO_SPEECH);
  });

  it("a failed transcription says the spoken content was not assessed (coverage partial)", () => {
    renderAr(
      <TranscriptStatusNote
        view={{
          state: "provider_failed",
          assessed: false,
          testMode: false,
          reason: "provider_down",
        }}
      />,
    );
    expect(screen.getByTestId("transcript-status")).toHaveTextContent("لم يُقيَّم الكلام المنطوق");
  });

  it("nothing to explain when the transcript is complete", () => {
    const { container } = renderAr(
      <TranscriptStatusNote
        view={{ state: "completed", assessed: true, testMode: false, reason: null }}
      />,
    );
    expect(container.querySelector("[data-testid=transcript-status]")).toBeNull();
  });
});
