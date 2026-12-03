import { AlertCircle, CheckCircle2, MessageSquare, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CLIENT_LIST } from '../../shared/clients';
import type {
  PerceptionAttempt,
  PerceptionExercise,
  PerceptionInterpretation,
} from '../../shared/types';
import { analyseMessagePerception, fetchPerceptionExercises } from '../lib/api';

interface PerceptionLabProps {
  initialMessage?: string;
}

const PRESET_MESSAGES = [
  'Okay. Fine.',
  "Why didn't you mention that last week?",
  'Have you tried just taking a walk when that happens?',
  "We're out of time for today. Let's pause here.",
];

export function PerceptionLab({ initialMessage = '' }: PerceptionLabProps) {
  const [mode, setMode] = useState<'compare' | 'exercise'>('compare');
  const [messageText, setMessageText] = useState(initialMessage || 'Okay. Fine.');
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>(['tara', 'maya', 'kabir']);
  const [prediction, setPrediction] = useState('');
  const [activeExercise, setActiveExercise] = useState<PerceptionExercise | null>(null);

  const [exercises, setExercises] = useState<PerceptionExercise[]>([]);
  const [attempts, setAttempts] = useState<PerceptionAttempt[]>([]);
  const [interpretations, setInterpretations] = useState<PerceptionInterpretation[]>([]);
  const [learningFeedback, setLearningFeedback] = useState<string | null>(null);
  const [disclaimer, setDisclaimer] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchPerceptionExercises()
      .then((res) => {
        setExercises(res.exercises);
        setAttempts(res.attempts);
        if (res.exercises.length > 0) {
          setActiveExercise(res.exercises[0]);
        }
      })
      .catch(() => {});
  }, []);

  function toggleClient(id: string) {
    setSelectedClientIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      return prev.length >= 4 ? [...prev.slice(1), id] : [...prev, id];
    });
  }

  async function handleAnalyse(saveAttempt: boolean) {
    const text =
      mode === 'exercise' && activeExercise ? activeExercise.promptMessage : messageText.trim();
    const targets =
      mode === 'exercise' && activeExercise ? activeExercise.targetClientIds : selectedClientIds;

    if (!text) return;
    setLoading(true);
    setError(null);
    try {
      const res = await analyseMessagePerception({
        messageText: text,
        clientIds: targets,
        predictedInterpretation: mode === 'exercise' ? prediction : undefined,
        exerciseId: mode === 'exercise' && activeExercise ? activeExercise.id : null,
        saveAttempt,
      });
      setInterpretations(res.interpretations);
      setLearningFeedback(res.learningFeedback);
      setDisclaimer(res.disclaimer);
      if (saveAttempt) {
        const refreshed = await fetchPerceptionExercises().catch(() => null);
        if (refreshed) setAttempts(refreshed.attempts);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyse message.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DDD5CC] pb-5">
        <div>
          <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#9A3B1B]">
            Communication Training
          </p>
          <h1 className="mt-1 font-serif-editorial text-2xl text-[#171614] sm:text-3xl">
            Message Perception Lab
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#5A4F48]">
            Explore how the same written therapist message can be perceived differently across client
            personalities, attachment sensitivities, and emotional states.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#DDD5CC] bg-white p-1">
          <button
            type="button"
            onClick={() => {
              setMode('compare');
              setInterpretations([]);
              setLearningFeedback(null);
            }}
            className={`rounded-md px-3.5 py-1.5 text-xs font-bold transition-colors ${
              mode === 'compare' ? 'bg-[#171614] text-white' : 'text-[#5A4F48]'
            }`}
          >
            Compare Personas
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('exercise');
              setInterpretations([]);
              setLearningFeedback(null);
            }}
            className={`rounded-md px-3.5 py-1.5 text-xs font-bold transition-colors ${
              mode === 'exercise' ? 'bg-[#171614] text-white' : 'text-[#5A4F48]'
            }`}
          >
            Guided Exercises ({exercises.length})
          </button>
        </div>
      </header>

      {mode === 'compare' ? (
        <section className="rounded-lg border border-[#DDD5CC] bg-white p-5 sm:p-6">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#171614]">
                Therapist Message to Test
              </label>
              <textarea
                rows={2}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder='e.g. "Okay. Fine."'
                className="mt-1.5 w-full rounded-lg border border-[#DDD5CC] bg-[#FAF7F4] px-3.5 py-2.5 text-sm text-[#171614] focus:border-[#9A3B1B] focus:outline-none"
              />
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[#5A4F48]">Presets:</span>
                {PRESET_MESSAGES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setMessageText(preset)}
                    className="rounded-full border border-[#DDD5CC] bg-[#FAF7F4] px-2.5 py-0.5 text-[11px] text-[#5A4F48] hover:border-[#9A3B1B] hover:text-[#171614]"
                  >
                    &ldquo;{preset}&rdquo;
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-bold text-[#171614]">
                Select Client Personas to Compare (1–4)
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                {CLIENT_LIST.map((cl) => {
                  const selected = selectedClientIds.includes(cl.id);
                  return (
                    <button
                      key={cl.id}
                      type="button"
                      onClick={() => toggleClient(cl.id)}
                      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                        selected
                          ? 'border-[#9A3B1B] bg-[#F9E5DD] text-[#9A3B1B]'
                          : 'border-[#DDD5CC] bg-white text-[#5A4F48] hover:border-[#171614]'
                      }`}
                    >
                      <img
                        src={cl.imageUrl}
                        alt={cl.name}
                        className="h-5 w-5 rounded-full object-cover object-top"
                      />
                      {cl.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-[#5A4F48]">
                Simulated possibilities only — not objective psychological truths.
              </span>
              <button
                type="button"
                disabled={loading || !messageText.trim()}
                onClick={() => void handleAnalyse(false)}
                className="inline-flex items-center gap-2 rounded-full bg-[#9A3B1B] px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#7E2E13] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {loading ? 'Analysing...' : 'Analyse Perception'}
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-2.5 lg:col-span-4">
            <h2 className="font-mono-editorial text-xs uppercase tracking-wider text-[#5A4F48]">
              Select an Exercise
            </h2>
            {exercises.map((ex) => {
              const active = activeExercise?.id === ex.id;
              return (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => {
                    setActiveExercise(ex);
                    setPrediction('');
                    setInterpretations([]);
                    setLearningFeedback(null);
                  }}
                  className={`w-full rounded-lg border p-4 text-left transition-colors ${
                    active
                      ? 'border-[#9A3B1B] bg-[#F9E5DD]/40'
                      : 'border-[#DDD5CC] bg-white hover:border-[#5A4F48]'
                  }`}
                >
                  <span className="font-mono-editorial text-[10px] uppercase tracking-wider text-[#9A3B1B]">
                    {ex.difficulty}
                  </span>
                  <p className="mt-1 font-serif-editorial text-base text-[#171614]">
                    &ldquo;{ex.promptMessage}&rdquo;
                  </p>
                  <p className="mt-1 text-xs text-[#5A4F48]">{ex.contextNote}</p>
                </button>
              );
            })}
          </div>

          <div className="rounded-lg border border-[#DDD5CC] bg-white p-5 sm:p-6 lg:col-span-8">
            {activeExercise && (
              <div className="space-y-4">
                <div className="rounded-lg border border-[#DDD5CC] bg-[#FAF7F4] p-4">
                  <p className="font-mono-editorial text-[10px] uppercase tracking-widest text-[#9A3B1B]">
                    Message Under Study
                  </p>
                  <p className="mt-1 font-serif-editorial text-xl text-[#171614]">
                    &ldquo;{activeExercise.promptMessage}&rdquo;
                  </p>
                  <p className="mt-2 text-xs text-[#5A4F48]">{activeExercise.contextNote}</p>
                  <p className="mt-1 text-xs font-bold text-[#1D5C63]">
                    Goal: {activeExercise.learningGoal}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#171614]">
                    Step 1: Predict how {activeExercise.targetClientIds.join(', ')} might perceive this
                  </label>
                  <textarea
                    rows={3}
                    value={prediction}
                    onChange={(e) => setPrediction(e.target.value)}
                    placeholder="Write your prediction before revealing the simulated client interpretations..."
                    className="mt-1.5 w-full rounded-lg border border-[#DDD5CC] bg-[#FAF7F4] px-3.5 py-2.5 text-sm text-[#171614] focus:border-[#9A3B1B] focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  disabled={loading || !prediction.trim()}
                  onClick={() => void handleAnalyse(true)}
                  className="inline-flex items-center gap-2 rounded-full bg-[#9A3B1B] px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#7E2E13] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {loading ? 'Generating Interpretations...' : 'Submit Prediction & Reveal'}
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-[#BA1A1A]/40 bg-[#FFDAD6]/40 p-4 text-xs text-[#93000A]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {learningFeedback && (
        <div className="rounded-lg border border-[#1D5C63]/30 bg-[#E2F0F1]/60 p-4 text-xs text-[#171614]">
          <p className="font-mono-editorial text-[10px] uppercase tracking-wider text-[#1D5C63]">
            Learning Feedback
          </p>
          <p className="mt-1 text-sm leading-relaxed">{learningFeedback}</p>
          {disclaimer && <p className="mt-2 text-[11px] text-[#5A4F48]">{disclaimer}</p>}
        </div>
      )}

      {interpretations.length > 0 && (
        <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {interpretations.map((item) => (
            <article
              key={item.clientId}
              className="flex flex-col justify-between rounded-lg border border-[#DDD5CC] bg-white p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2 border-b border-[#DDD5CC] pb-3">
                  <h3 className="font-serif-editorial text-lg text-[#171614]">
                    {item.clientName}
                  </h3>
                  <span className="rounded-full bg-[#F9E5DD] px-2.5 py-0.5 font-mono-editorial text-[10px] font-bold text-[#9A3B1B]">
                    {item.perceivedTone}
                  </span>
                </div>

                <div className="mt-3 space-y-2.5 text-xs">
                  <div>
                    <p className="font-bold text-[#5A4F48]">Simulated Reading</p>
                    <p className="mt-0.5 italic text-[#171614]">&ldquo;{item.interpretation}&rdquo;</p>
                  </div>

                  <div>
                    <p className="font-bold text-[#5A4F48]">Emotional Reaction</p>
                    <p className="mt-0.5 text-[#171614]">{item.emotionalReaction}</p>
                  </div>

                  <div>
                    <p className="font-bold text-[#5A4F48]">Why Perceived This Way</p>
                    <p className="mt-0.5 text-[#5A4F48]">{item.whyPerceivedThisWay}</p>
                  </div>

                  {item.influencingTokens.length > 0 && (
                    <div>
                      <p className="font-bold text-[#5A4F48]">Trigger Tokens / Punctuation</p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {item.influencingTokens.map((tok, i) => (
                          <span
                            key={`${tok}-${i}`}
                            className="rounded border border-[#DDD5CC] bg-[#FAF7F4] px-1.5 py-0.5 font-mono-editorial text-[10px] text-[#9A3B1B]"
                          >
                            {tok}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 rounded border border-[#1D5C63]/20 bg-[#E2F0F1]/40 p-3 text-xs">
                <p className="font-bold text-[#1D5C63]">Alternative Wording</p>
                <p className="mt-0.5 text-[#171614]">&ldquo;{item.alternativeWording}&rdquo;</p>
                <p className="mt-1.5 text-[11px] text-[#5A4F48]">{item.learningNote}</p>
              </div>
            </article>
          ))}
        </section>
      )}

      {attempts.length > 0 && (
        <section className="rounded-lg border border-[#DDD5CC] bg-white p-5">
          <div className="mb-3 flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[#9A3B1B]" />
            <h2 className="font-serif-editorial text-lg text-[#171614]">
              Recent Perception Attempts ({attempts.length})
            </h2>
          </div>
          <div className="space-y-2.5">
            {attempts.slice(0, 5).map((att) => (
              <div
                key={att.id}
                className="rounded border border-[#DDD5CC] bg-[#FAF7F4] p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#171614]">
                    &ldquo;{att.messageText}&rdquo;
                  </span>
                  <span className="font-mono-editorial text-[10px] text-[#5A4F48]">
                    {new Date(att.createdAt).toLocaleDateString()}
                  </span>
                </div>
                {att.predictedInterpretation && (
                  <p className="mt-1 text-[#5A4F48]">
                    <strong>Your prediction:</strong> {att.predictedInterpretation}
                  </p>
                )}
                <p className="mt-1 text-[#1D5C63]">{att.learningFeedback}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
