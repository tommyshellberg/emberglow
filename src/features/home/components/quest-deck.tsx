import {
  BookOpen,
  Feather,
  Hourglass,
  Layers,
  Users,
} from 'lucide-react-native';
import * as React from 'react';
import {
  type LayoutChangeEvent,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import QuestCard, { type HomeQuestMode } from '@/components/home/quest-card';
import {
  ANIMATION_TIMINGS,
  CARD_HEIGHT,
  CARD_WIDTH,
  DECK_HEIGHT,
  DECK_PEEK_OFFSET,
  DECK_REARMOST_OPACITY,
  DECK_SCALE_STEP,
  DECK_SWIPE_THRESHOLD,
  MIN_CARD_HEIGHT,
} from '@/features/home/constants/home-constants';
import { colors, easing, fontFamily, palette, withAlpha } from '@/theme';

export interface QuestDeckItem {
  id: string;
  mode: HomeQuestMode;
  title: string;
  subtitle: string;
  duration: number;
  xp: number;
  description: string;
  progress: number;
  showProgress?: boolean;
  requiresPremium?: boolean;
  isCompleted?: boolean;
  onRestart?: () => void;
}

export interface QuestDeckProps {
  data: QuestDeckItem[];
  activeIndex: number;
  /** delta is +1 (next) or -1 (previous); the caller wraps modulo its own item count. */
  onAdvance: (delta: number) => void;
}

const MODE_META: Record<
  HomeQuestMode,
  { label: string; Icon: typeof BookOpen }
> = {
  story: { label: 'Story', Icon: BookOpen },
  custom: { label: 'Custom', Icon: Feather },
  cooperative: { label: 'Co-op', Icon: Users },
  holdout: { label: 'Hold Out', Icon: Hourglass },
};

// Front card rests at the bottom of the (taller) deck container so the back
// cards have room to peek above its top edge ("The deck mechanic").
const CARD_TOP = DECK_HEIGHT - CARD_HEIGHT;

/**
 * Front-card height for the vertical space the deck is given: the full
 * CARD_HEIGHT when it fits above the back cards' peek room, otherwise
 * whatever is left, but never below MIN_CARD_HEIGHT.
 */
export function deckCardHeight(availableHeight: number): number {
  return Math.max(
    MIN_CARD_HEIGHT,
    Math.min(CARD_HEIGHT, availableHeight - CARD_TOP)
  );
}

/**
 * translateY for a deck card `order` steps back. RN scales from the view's
 * own center, not a top-center pivot like the web reference's
 * `transform-origin: top center` — the second term corrects for that so the
 * card still peeks up from a fixed top edge instead of shrinking
 * symmetrically around its middle. The correction depends on the card's
 * height, which the deck now sizes to the screen.
 */
export function deckCardOffsetY(order: number, cardHeight: number): number {
  'worklet';
  const scale = 1 - order * DECK_SCALE_STEP;
  return -DECK_PEEK_OFFSET * order - (cardHeight * (1 - scale)) / 2;
}

/**
 * The Play screen's stacked mode deck (story / custom / co-op / hold out)
 * — a
 * card-deck picker per the play-screen handoff, replacing a horizontal
 * carousel. Back cards each peek DECK_PEEK_OFFSET pt above the card in
 * front, labeled with a strip across their exposed edge; tapping any back card or swiping the
 * deck advances to the next mode.
 *
 * Uses `PanResponder` rather than `react-native-gesture-handler`'s
 * `Gesture`/`GestureDetector` API. Historical reason: the repo's
 * `__mocks__/react-native-gesture-handler.ts` was broken (stale
 * `src/mocks.ts` path), so `GestureDetector` couldn't render in tests.
 * That mock has since been fixed (it now mirrors the package's official
 * jestSetup, so `GestureDetector` works — see decision-slider.tsx), but
 * PanResponder is kept here: it works, and swapping gesture systems is a
 * behavior change with no payoff for this deck.
 */
export function QuestDeck({ data, activeIndex, onAdvance }: QuestDeckProps) {
  const total = data.length;
  const nextItem = data[(activeIndex + 1) % total];
  const nextLabel = nextItem ? MODE_META[nextItem.mode].label : '';

  // Full size until the first layout pass reports how much room there is.
  const [cardHeight, setCardHeight] = React.useState(CARD_HEIGHT);
  const handleLayout = (event: LayoutChangeEvent) => {
    setCardHeight(deckCardHeight(event.nativeEvent.layout.height));
  };

  // `PanResponder.create` below runs once, at mount, so anything its handlers
  // close over is frozen at that moment. `onAdvance` is not stable: the caller
  // rebuilds it every time the active card changes. A captured copy therefore
  // always advances from whichever card was showing at mount, which made the
  // deck unswipeable past the second card. Keep a ref pointed at the current
  // prop and read it when the gesture ends.
  const onAdvanceRef = React.useRef(onAdvance);
  React.useEffect(() => {
    onAdvanceRef.current = onAdvance;
  }, [onAdvance]);

  const panResponder = React.useRef(
    PanResponder.create({
      // Only claim the responder once a drag is clearly horizontal and past
      // the swipe threshold, so vertical scrolling of the screen still wins.
      onMoveShouldSetPanResponder: (_evt, gestureState) =>
        Math.abs(gestureState.dx) > DECK_SWIPE_THRESHOLD &&
        Math.abs(gestureState.dx) > Math.abs(gestureState.dy),
      onPanResponderRelease: (_evt, gestureState) => {
        if (gestureState.dx <= -DECK_SWIPE_THRESHOLD) {
          onAdvanceRef.current(1);
        } else if (gestureState.dx >= DECK_SWIPE_THRESHOLD) {
          onAdvanceRef.current(-1);
        }
      },
    })
  ).current;

  return (
    // Fills the space the screen leaves between header and footer, so its
    // measured height is what the deck may use; the deck centers inside it.
    <View
      style={styles.wrapper}
      testID="quest-deck-area"
      onLayout={handleLayout}
    >
      <View
        style={{ height: cardHeight + CARD_TOP }}
        testID="quest-deck"
        {...panResponder.panHandlers}
      >
        {data.map((item, i) => {
          const order = (i - activeIndex + total) % total;
          return (
            <DeckCard
              key={item.id}
              item={item}
              order={order}
              total={total}
              cardHeight={cardHeight}
              onAdvance={() => onAdvance(1)}
            />
          );
        })}
      </View>
    </View>
  );
}

function DeckCard({
  item,
  order,
  total,
  cardHeight,
  onAdvance,
}: {
  item: QuestDeckItem;
  order: number;
  total: number;
  cardHeight: number;
  onAdvance: () => void;
}) {
  const orderValue = useSharedValue(order);

  React.useEffect(() => {
    orderValue.value = withTiming(order, {
      duration: ANIMATION_TIMINGS.DECK_TRANSITION,
      easing: Easing.bezier(...easing.emberOut),
    });
  }, [order, orderValue]);

  const animatedStyle = useAnimatedStyle(() => {
    const o = orderValue.value;
    const scale = 1 - o * DECK_SCALE_STEP;
    // The translate must come FIRST in the transform array: a later
    // transform operates in the earlier one's coordinate space, so
    // translating after the scale would shrink the offset by the scale
    // factor and leave the rearmost card ~5pt short of its full peek.
    const translateY = deckCardOffsetY(o, cardHeight);
    // Only the rearmost card dims (0.55); every other order stays fully
    // opaque, including mid-stack peekers on decks deeper than 3.
    const opacity =
      total <= 1
        ? 1
        : total === 2
          ? interpolate(o, [0, 1], [1, DECK_REARMOST_OPACITY])
          : interpolate(
              o,
              [0, total - 2, total - 1],
              [1, 1, DECK_REARMOST_OPACITY]
            );

    return { transform: [{ translateY }, { scale }], opacity };
  });

  const meta = MODE_META[item.mode];
  const isFront = order === 0;
  // One id per mode, so a flow can read which card is front instead of
  // counting swipes. `cooperative` is the only mode whose name differs
  // from the anchor the e2e suite uses — it names that card `coop` — so
  // spell it out rather than deriving an id that reads `…-cooperative`.
  const slotTestID =
    item.mode === 'cooperative' ? 'deck-card-coop' : `deck-card-${item.mode}`;

  const card = (
    <QuestCard
      testID={`${slotTestID}-card`}
      height={cardHeight}
      mode={item.mode}
      title={item.title}
      subtitle={item.subtitle}
      duration={item.duration}
      xp={item.xp}
      description={item.description}
      progress={item.progress}
      showProgress={item.showProgress}
      requiresPremium={item.requiresPremium}
      isCompleted={item.isCompleted}
      onRestart={item.onRestart}
    />
  );

  return (
    <Animated.View
      testID={slotTestID}
      style={[styles.cardSlot, animatedStyle, { zIndex: total - order }]}
    >
      {isFront ? (
        card
      ) : (
        <Pressable
          onPress={onAdvance}
          accessibilityRole="button"
          accessibilityLabel={`Show ${meta.label} card`}
        >
          {card}
          <View style={styles.strip} pointerEvents="none">
            <meta.Icon size={13} color={palette.sandy} />
            <Text style={styles.stripLabel}>{meta.label}</Text>
          </View>
        </Pressable>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
    justifyContent: 'center',
    width: CARD_WIDTH,
    alignSelf: 'center',
  },
  cardSlot: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: CARD_TOP,
  },
  strip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 6,
    backgroundColor: withAlpha(palette.richBlack, 0.6),
  },
  stripLabel: {
    fontFamily: fontFamily.bold,
    fontSize: 12,
    letterSpacing: 12 * 0.08,
    textTransform: 'uppercase',
    color: palette.sandy,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
    marginBottom: 14,
  },
  hintText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12.5,
    color: colors.text.muted,
  },
});
