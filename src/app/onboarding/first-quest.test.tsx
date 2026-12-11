import React from 'react';

import { prepareFirstQuestTimer } from '@/lib/onboarding/prepare-first-quest-timer';
import { act, fireEvent, render, screen } from '@/lib/test-utils';

import FirstQuestScreen from './first-quest';

const mockCapture = jest.fn();
const mockPrepareQuest = jest.fn();
const mockSetServerAvailableQuests = jest.fn();

const mockServerQuest = {
  _id: 'mongo-id-1',
  customId: 'quest-1',
  mode: 'story',
  title: 'A Confused Awakening',
  durationMinutes: 3,
  reward: { xp: 100 },
  story: 'You wake beneath tall pines.',
  recap: 'You woke in the forest.',
  options: [],
};
const mockQuestResponse = { data: { quests: [mockServerQuest] } };

jest.mock('posthog-react-native', () => {
  const posthog = { capture: (...args: unknown[]) => mockCapture(...args) };
  return { usePostHog: () => posthog };
});

// The shared Reanimated mock has no useReducedMotion or withRepeat.
jest.mock('react-native-reanimated', () => {
  const { View, Text } = require('react-native');
  return {
    __esModule: true,
    default: { View, Text },
    Easing: {
      bezier: () => undefined,
      inOut: () => undefined,
      sin: undefined,
    },
    useReducedMotion: () => true,
    useSharedValue: (value: unknown) => ({ value }),
    useAnimatedStyle: () => ({}),
    withTiming: (value: unknown) => value,
    withDelay: (_: unknown, value: unknown) => value,
    withRepeat: (value: unknown) => value,
    withSequence: (value: unknown) => value,
  };
});

jest.mock('@/api/quest', () => ({
  useNextAvailableQuests: () => mockQuestResponse,
}));

jest.mock('@/lib/onboarding/prepare-first-quest-timer', () => ({
  prepareFirstQuestTimer: jest.fn(() => Promise.resolve()),
}));

jest.mock('@/store/quest-store', () => ({
  useQuestStore: (selector: (state: object) => unknown) =>
    selector({
      prepareQuest: mockPrepareQuest,
      setServerAvailableQuests: mockSetServerAvailableQuests,
    }),
}));

jest.mock('@/store/character-store', () => ({
  useCharacterStore: (selector: (state: object) => unknown) =>
    selector({ character: { name: 'Rowan' } }),
}));

jest.mock('@/lib/services/audio-cache.service', () => ({
  audioCacheService: { preloadAudio: jest.fn(() => Promise.resolve()) },
}));

jest.mock('@/components/emberglow', () => {
  const { Pressable, Text } = require('react-native');
  return {
    DecisionSlider: ({
      onCommit,
      testID,
    }: {
      onCommit: () => void;
      testID: string;
    }) => <Pressable testID={testID} onPress={onCommit} />,
    EyebrowLabel: ({ children }: { children: React.ReactNode }) => (
      <Text>{children}</Text>
    ),
  };
});

jest.mock('@/components/onboarding/ember-progress', () => ({
  EmberProgress: () => null,
}));

jest.mock('@/components/ui', () => ({
  BackgroundImage: () => null,
  FocusAwareStatusBar: () => null,
}));

const expectedClientQuest = {
  ...mockServerQuest,
  id: 'quest-1',
  poiSlug: '',
};

describe('FirstQuestScreen starting the first quest', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('reports the tap and sets up the timer for the converted quest', () => {
    render(<FirstQuestScreen />);

    fireEvent.press(screen.getByTestId('wake-up-button'));

    expect(mockCapture).toHaveBeenCalledWith(
      'onboarding_trigger_start_first_quest'
    );
    expect(mockPrepareQuest).toHaveBeenCalledWith(expectedClientQuest);
    expect(prepareFirstQuestTimer).toHaveBeenCalledTimes(1);
    expect(prepareFirstQuestTimer).toHaveBeenCalledWith(
      expectedClientQuest,
      expect.any(Function)
    );
  });

  it('leaves the success event to the timer helper', async () => {
    render(<FirstQuestScreen />);

    fireEvent.press(screen.getByTestId('wake-up-button'));
    // Let the screen's code after the awaited helper run.
    await act(async () => {});

    expect(mockCapture.mock.calls.map(([event]) => event)).toEqual([
      'onboarding_open_first_quest_screen',
      'onboarding_trigger_start_first_quest',
      'onboarding_prepare_first_quest',
    ]);
  });

  it('sends the timer helper events to analytics', () => {
    render(<FirstQuestScreen />);
    fireEvent.press(screen.getByTestId('wake-up-button'));
    const capture = jest.mocked(prepareFirstQuestTimer).mock.calls[0][1];

    capture('onboarding_error_first_quest_timer', { reason: 'timeout' });

    expect(mockCapture).toHaveBeenCalledWith(
      'onboarding_error_first_quest_timer',
      { reason: 'timeout' }
    );
  });
});
