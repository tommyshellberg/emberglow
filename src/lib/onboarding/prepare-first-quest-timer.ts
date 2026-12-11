import { log } from '@/lib/services/logger.service';
import QuestTimer from '@/lib/services/quest-timer';
import type { StoryQuestTemplate } from '@/store/types';

// How long timer setup may run before we report it as stalled.
export const FIRST_QUEST_TIMER_LIMIT_MS = 40000;

type Capture = (
  event: string,
  properties: Record<string, string | number | boolean>
) => void;

/**
 * Sets up the timer for the first quest and reports how it went.
 *
 * Never throws: the user has already moved on to the pending-quest screen.
 * The time limit only reports. It does not cancel the setup, so a slow setup
 * that finishes later still reports its result, with `after_timeout: true`.
 */
export async function prepareFirstQuestTimer(
  quest: StoryQuestTemplate,
  capture: Capture,
  limitMs: number = FIRST_QUEST_TIMER_LIMIT_MS
): Promise<void> {
  const startedAt = Date.now();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    capture('onboarding_error_first_quest_timer', {
      reason: 'timeout',
      duration_ms: limitMs,
    });
  }, limitMs);

  try {
    await QuestTimer.prepareQuest(quest);
    capture('onboarding_success_start_first_quest', {
      duration_ms: Date.now() - startedAt,
      after_timeout: timedOut,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    capture('onboarding_error_first_quest_timer', {
      reason: 'error',
      error: message,
      duration_ms: Date.now() - startedAt,
      after_timeout: timedOut,
    });
    log.error('Failed to prepare first quest timer', { error: message });
  } finally {
    clearTimeout(timeout);
  }
}
