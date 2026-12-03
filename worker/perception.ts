import type { PerceptionExercise } from '../shared/types';

export const DEFAULT_PERCEPTION_EXERCISES: PerceptionExercise[] = [
  {
    id: 'ex-okay-fine',
    promptMessage: 'Okay. Fine.',
    contextNote:
      'Sent immediately after a client hesitantly admits they skipped an agreed reflection exercise.',
    targetClientIds: ['tara', 'maya', 'kabir'],
    learningGoal:
      'Observe how two-word period-terminated replies can read as anger, disappointment, or casual acceptance depending on attachment and anxiety.',
    difficulty: 'foundational',
  },
  {
    id: 'ex-why-earlier',
    promptMessage: "Why didn't you mention that in our last session?",
    contextNote:
      'Sent when a client reveals a major family conflict in Session 2 that was never brought up in Session 1.',
    targetClientIds: ['anonymous', 'kabir', 'rohan'],
    learningGoal:
      'Notice how "Why didn\'t you" framing can trigger shame, defensiveness, or self-justification instead of curiosity.',
    difficulty: 'intermediate',
  },
  {
    id: 'ex-try-journaling',
    promptMessage: 'Have you tried journaling or taking a walk when that happens?',
    contextNote:
      'Sent early in a session right after a client describes feeling hollow or restless.',
    targetClientIds: ['liam', 'anonymous', 'maya'],
    learningGoal:
      'Explore how quick practical tips can feel invalidating or dismissive when a client has not yet felt heard.',
    difficulty: 'intermediate',
  },
  {
    id: 'ex-stop-here',
    promptMessage: "We're out of time for today. Let's pick this up next week.",
    contextNote:
      'Sent right after a client shares something vulnerable for the first time.',
    targetClientIds: ['tara', 'maya', 'rohan'],
    learningGoal:
      'Practise closing a text session warmly without leaving a vulnerable client feeling abruptly cut off.',
    difficulty: 'advanced',
  },
];

export async function ensurePerceptionExercisesSeeded(db: D1Database): Promise<void> {
  const now = new Date().toISOString();
  for (const ex of DEFAULT_PERCEPTION_EXERCISES) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO perception_exercises (
           id, prompt_message, context_note, target_client_ids_json,
           learning_goal, difficulty, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        ex.id,
        ex.promptMessage,
        ex.contextNote,
        JSON.stringify(ex.targetClientIds),
        ex.learningGoal,
        ex.difficulty,
        now
      )
      .run();
  }
}
