import QuestTimer from '@/lib/services/quest-timer';
import { log } from '@/lib/services/logger.service';
import type { StoryQuestTemplate } from '@/store/types';

import {
  FIRST_QUEST_TIMER_LIMIT_MS,
  prepareFirstQuestTimer,
} from './prepare-first-quest-timer';

jest.mock('@/lib/services/quest-timer', () => ({
  __esModule: true,
  default: { prepareQuest: jest.fn() },
}));

jest.mock('@/lib/services/logger.service', () => ({
  log: { error: jest.fn() },
}));

const mockPrepareQuest = jest.mocked(QuestTimer.prepareQuest);
const quest = { id: 'quest-1', mode: 'story' } as StoryQuestTemplate;

/** A timer setup that finishes only when the test says so. */
function controlledSetup() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  mockPrepareQuest.mockReturnValue(
    new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    })
  );
  return { resolve, reject };
}

describe('prepareFirstQuestTimer', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('waits 40 seconds by default', () => {
    expect(FIRST_QUEST_TIMER_LIMIT_MS).toBe(40000);
  });

  it('reports one success when setup finishes before the limit', async () => {
    const capture = jest.fn();
    const setup = controlledSetup();

    const done = prepareFirstQuestTimer(quest, capture);
    await jest.advanceTimersByTimeAsync(1200);
    setup.resolve();
    await done;
    await jest.runOnlyPendingTimersAsync();

    expect(mockPrepareQuest).toHaveBeenCalledWith(quest);
    expect(capture.mock.calls).toEqual([
      [
        'onboarding_success_start_first_quest',
        { duration_ms: 1200, after_timeout: false },
      ],
    ]);
    expect(log.error).not.toHaveBeenCalled();
  });

  it('reports the error, without throwing, when setup fails', async () => {
    const capture = jest.fn();
    const setup = controlledSetup();

    const done = prepareFirstQuestTimer(quest, capture);
    await jest.advanceTimersByTimeAsync(700);
    setup.reject(new Error('native module unavailable'));
    await expect(done).resolves.toBeUndefined();
    await jest.runOnlyPendingTimersAsync();

    expect(capture.mock.calls).toEqual([
      [
        'onboarding_error_first_quest_timer',
        {
          reason: 'error',
          error: 'native module unavailable',
          duration_ms: 700,
          after_timeout: false,
        },
      ],
    ]);
    expect(log.error).toHaveBeenCalledWith(
      'Failed to prepare first quest timer',
      { error: 'native module unavailable' }
    );
  });

  it('reports a timeout when setup never finishes', async () => {
    const capture = jest.fn();
    controlledSetup();

    void prepareFirstQuestTimer(quest, capture);
    await jest.advanceTimersByTimeAsync(FIRST_QUEST_TIMER_LIMIT_MS * 3);

    expect(capture.mock.calls).toEqual([
      [
        'onboarding_error_first_quest_timer',
        { reason: 'timeout', duration_ms: 40000 },
      ],
    ]);
  });

  it('still reports success when setup finishes after the limit', async () => {
    const capture = jest.fn();
    const setup = controlledSetup();

    const done = prepareFirstQuestTimer(quest, capture);
    await jest.advanceTimersByTimeAsync(45000);
    setup.resolve();
    await done;

    expect(capture.mock.calls).toEqual([
      [
        'onboarding_error_first_quest_timer',
        { reason: 'timeout', duration_ms: 40000 },
      ],
      [
        'onboarding_success_start_first_quest',
        { duration_ms: 45000, after_timeout: true },
      ],
    ]);
  });

  it('marks an error that arrives after the limit', async () => {
    const capture = jest.fn();
    const setup = controlledSetup();

    const done = prepareFirstQuestTimer(quest, capture);
    await jest.advanceTimersByTimeAsync(45000);
    setup.reject(new Error('gave up'));
    await done;

    expect(capture).toHaveBeenLastCalledWith(
      'onboarding_error_first_quest_timer',
      {
        reason: 'error',
        error: 'gave up',
        duration_ms: 45000,
        after_timeout: true,
      }
    );
  });

  it('reports the timeout exactly at the limit, not before', async () => {
    const capture = jest.fn();
    controlledSetup();

    void prepareFirstQuestTimer(quest, capture, 5000);
    await jest.advanceTimersByTimeAsync(4999);
    expect(capture).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1);
    expect(capture.mock.calls).toEqual([
      [
        'onboarding_error_first_quest_timer',
        { reason: 'timeout', duration_ms: 5000 },
      ],
    ]);
  });
});
