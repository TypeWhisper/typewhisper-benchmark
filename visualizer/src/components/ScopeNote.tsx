import { useAppState } from "../lib/app-state-context";
import { ACCENTED, categoryName, inSentence, tierSuites } from "../data/metrics";
import { tr } from "../lib/i18n";

/** Says what the WER columns pool, and offers the accented-speech switch. */
export function ScopeNote() {
  const { state, navigate } = useAppState();
    const extra = [
    state.cat ? tr("{category} only", { category: inSentence(categoryName(state.cat)) }) : null,
    state.origin === "public" ? tr("real recordings only") : state.origin === "synthetic" ? tr("synthetic clips only") : null,
  ].filter(Boolean);
  const accentedRelevant = state.cat === null || state.cat === ACCENTED;
  return (
    <p className="note max-w-4xl">{tr("WER, the word error rate, is the share of words a model gets wrong, leaves out or adds. Lower is better.")}{" "}{tr("WER and CER pool the {suites} of each language over clips{extra}.", { suites: tierSuites(state.tier), extra: extra.length ? ` (${extra.join(", ")})` : "" })}{" "}
      {accentedRelevant && state.cat !== ACCENTED && (
        <>
          {state.acc
            ? tr("Accented-speech suites are included, as in the PR tables; their references do not match the audio, which raises every model's WER. ")
            : tr("Accented-speech suites are left out: their references do not match the audio, so every model scores about 90% there. ")}
          <button
            type="button"
            className="link underline decoration-dotted underline-offset-2"
            onClick={() => navigate((s) => ({ ...s, acc: !s.acc }), { replace: true })}
          >
            {state.acc ? tr("Leave them out") : tr("Include them")}
          </button>
        </>
      )}
    </p>
  );
}
