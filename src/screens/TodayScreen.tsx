import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { RangeChartCard, useChartSelection } from '../components/RangeChartCard';
import type { RangeChart, SetRange } from '../progress/allSets';
import { AvatarStack, Button, Card, Icon, Ring, RollingNumber, StreakChip, TabHeader, Text, WeekStrip, color, gutter, type, space, radius } from '../ui';
import { todayActionRows, todayVisibleRows, type OpenChallenge } from '../battles/openChallenges';
import { YourTurnList } from './compete/YourTurnList';
import { heroLabel, type TodayChallengeCard, type TodayHero, type TodayView } from '../ui/models/today';

const RING_START = 0.0001;

export function TodayScreen({
  view,
  date,
  banner,
  note,
  depth,
  onStart,
  onGoal,
  onLeague,
  onChallenge,
  onNewChallenge,
  onInvite,
  onHowItWorks,
  onSeeAll,
  openRows,
  rangeChart,
  onOpenRange,
  optInBanner,
  active = true,
}: {
  view: TodayView;
  /** "Wednesday, November 25". */
  date: string;
  banner?: string | null;
  note?: string | null;
  /** False on iPhones without a Face ID camera: no Start button. */
  depth: boolean;
  onStart: () => void;
  onGoal: () => void;
  onLeague: () => void;
  onChallenge: (battleId: string) => void;
  onNewChallenge: () => void;
  onInvite: () => void;
  onHowItWorks: () => void;
  onSeeAll?: () => void;
  openRows?: OpenChallenge[] | null;
  /** The Week / Month / Year chart for the signed-in or on-phone sets; null while sets load or when there are none. */
  rangeChart?: { range: SetRange; chart: RangeChart; onRange: (r: SetRange) => void } | null;
  onOpenRange?: (r: SetRange) => void;
  optInBanner?: React.ReactNode;
  active?: boolean;
}) {
  // Keep showing the last hero while Today is hidden, so the fill and roll play once it is visible.
  const [seen, setSeen] = useState(view.hero);
  if (active && seen !== view.hero) setSeen(view.hero);
  const hero = active ? view.hero : seen;
  return (
    <ScrollView style={styles.root} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <TabHeader title="Today" subtitle={date} right={view.streak != null ? <StreakChip days={view.streak} /> : null} />
      {banner ? (
        <Text variant="footnote" style={styles.banner}>
          {banner}
        </Text>
      ) : null}

      <Hero hero={hero} onGoal={onGoal} />
      {view.line ? (
        <Text
          variant="subhead"
          align="center"
          tone={view.line.tone}
          weight={view.line.tone === 'signal' ? '600' : undefined}
          style={styles.line}
        >
          {view.line.text}
        </Text>
      ) : null}
      {note ? (
        <Text variant="footnote" align="center" style={styles.note}>
          {note}
        </Text>
      ) : null}

      {depth ? (
        <Button
          title={view.primary.title}
          kind={view.primary.kind}
          icon="play"
          onPress={onStart}
          style={view.hero.kind === 'count' ? styles.startAfterCount : styles.start}
        />
      ) : (
        <Text variant="subhead" align="center" style={styles.start}>
          This iPhone can't count reps. It needs a Face ID camera.
        </Text>
      )}

      {optInBanner ? <View style={styles.optIn}>{optInBanner}</View> : null}

      {view.league ? (
        <Card padding={0} onPress={onLeague} style={styles.firstCard} accessibilityLabel={`${view.league.title}. ${view.league.detail}`}>
          <View style={styles.row}>
            <View style={styles.grow}>
              <Text variant="footnote" weight="500">
                {view.league.label}
              </Text>
              <Text variant="headline" style={styles.cardTitle}>
                {view.league.title}
              </Text>
              {view.league.detail ? <Text variant="footnote">{view.league.detail}</Text> : null}
            </View>
            <AvatarStack people={view.league.people} />
            <Icon name="chev" size={13} color={color.tertiary} />
          </View>
        </Card>
      ) : null}

      {(() => {
        const today = todayActionRows(openRows ?? []);
        const visible = todayVisibleRows(openRows ?? []);
        if (visible.length > 0) {
          return (
            <YourTurnList
              rows={visible}
              cap={3}
              seeAll={today.seeAll}
              showWaiting={false}
              onOpen={onChallenge}
              onSeeAll={onSeeAll}
            />
          );
        }
        if (view.challenge) {
          return (
            <ChallengeRow
              card={view.challenge}
              first={!view.league}
              onNewChallenge={onNewChallenge}
            />
          );
        }
        return null;
      })()}

      {view.betterWithFriends ? (
        <Card padding={0} style={view.league || view.challenge ? styles.card : styles.firstCard}>
          <View style={[styles.row, styles.rowRoomy]}>
            <View style={[styles.circle, styles.circleLarge]}>
              <Icon name="people" size={20} />
            </View>
            <View style={styles.grow}>
              <Text variant="headline" style={styles.small}>
                Better with friends
              </Text>
              <Text variant="footnote">A weekly league and head-to-head challenges.</Text>
            </View>
            <Button title="Invite" kind="tinted" size="small" onPress={onInvite} />
          </View>
        </Card>
      ) : null}

      {view.howItWorks ? (
        <Card padding={0} onPress={onHowItWorks} style={styles.card} accessibilityLabel="How it works">
          <View style={styles.row}>
            <View style={styles.tile}>
              <Icon name="info" size={16} />
            </View>
            <Text variant="body" style={[styles.grow, styles.small]}>
              How it works
            </Text>
            <Icon name="chev" size={13} color={color.tertiary} />
          </View>
        </Card>
      ) : null}

      {view.week ? <WeekStrip days={view.week} style={styles.card} /> : null}
      {rangeChart ? <TodayChart {...rangeChart} onOpen={onOpenRange} /> : null}
    </ScrollView>
  );
}

function TodayChart({ range, chart, onRange, onOpen }: { range: SetRange; chart: RangeChart; onRange: (r: SetRange) => void; onOpen?: (r: SetRange) => void }) {
  const selection = useChartSelection(range);
  return (
    <View onTouchStart={selection.clearOnOutsideTouch} style={styles.card}>
      <RangeChartCard chart={chart} range={range} onRange={onRange} selection={selection} onOpen={onOpen ? () => onOpen(range) : undefined} />
    </View>
  );
}

function Hero({ hero, onGoal }: { hero: TodayHero; onGoal: () => void }) {
  if (hero.kind === 'count') {
    return (
      <View style={styles.count} accessible accessibilityLabel={heroLabel(hero)}>
        <RollingNumber
          value={hero.reps}
          distance={14}
          render={(n) => (
            <Text variant="hero" size={104} tone={n === 0 ? 'secondary' : 'label'}>
              {String(n)}
            </Text>
          )}
        />
        <Text variant="subhead" style={styles.countCaption}>
          push-ups today
        </Text>
        <Pressable accessibilityRole="button" onPress={onGoal} style={({ pressed }) => [styles.goalPill, pressed && styles.pressed]}>
          <Text variant="subhead" weight="600" tone="label">
            Set a daily goal
          </Text>
          <Icon name="chev" size={13} color={color.tertiary} />
        </Pressable>
      </View>
    );
  }
  const ring = hero.kind === 'ring';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={heroLabel(hero)}
      accessibilityHint="Opens your daily goal"
      onPress={onGoal}
      style={styles.ringWrap}
    >
      <Ring progress={ring ? Math.max(RING_START, hero.progress) : 0} done={ring && hero.done}>
        <RollingNumber
          value={hero.reps}
          distance={11}
          render={(n) => (
            <Text variant="hero" size={84} tone={n === 0 ? 'secondary' : 'label'}>
              {String(n)}
            </Text>
          )}
        />
        <Text variant="subhead" style={styles.ringCaption}>
          {ring ? `of ${hero.target} today` : 'Rest day'}
        </Text>
      </Ring>
    </Pressable>
  );
}

function ChallengeRow({
  card,
  first,
  onNewChallenge,
}: {
  card: TodayChallengeCard;
  first: boolean;
  onNewChallenge: () => void;
}) {
  const style = first ? styles.firstCard : styles.card;
  return (
    <Card padding={0} style={style}>
      <View style={styles.row}>
        <View style={styles.circle}>
          <Icon name="bolt" size={18} />
        </View>
        <View style={styles.grow}>
          <Text variant="headline" style={styles.small}>
            {card.title}
          </Text>
          <Text variant="footnote">{card.detail}</Text>
        </View>
        <Button title="New" kind="tinted" size="small" onPress={onNewChallenge} accessibilityLabel="New challenge" />
      </View>
    </Card>
  );
}


const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  content: { paddingHorizontal: gutter, paddingBottom: space.xxl },
  banner: { marginTop: space.xs },
  ringWrap: { alignSelf: 'center', marginTop: space.md },
  ringCaption: { marginTop: space.tight },
  count: { alignItems: 'center', marginTop: space[46] },
  countCaption: { marginTop: space.xs, fontSize: type.body.fontSize, lineHeight: type.body.lineHeight },
  goalPill: {
    marginTop: space.inset,
    height: 30,
    paddingHorizontal: space.inset,
    borderRadius: radius.capsule,
    backgroundColor: color.fill.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[5],
  },
  pressed: { opacity: 0.7 },
  line: { marginTop: space.sm },
  note: { marginTop: space.tight },
  start: { marginTop: space.loose },
  startAfterCount: { marginTop: space.sheet },
  optIn: { marginTop: space.sm },
  firstCard: { marginTop: space.sm },
  card: { marginTop: space.compact },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, paddingHorizontal: space.inset },
  rowRoomy: { paddingVertical: space.inset, paddingHorizontal: space.inset },
  grow: { flex: 1, minWidth: 0 },
  cardTitle: { marginTop: space[3] },
  small: { fontSize: type.subhead.fontSize, lineHeight: type.subhead.lineHeight },
  circle: { width: 36, height: 36, borderRadius: radius.bubble, backgroundColor: color.elevated, alignItems: 'center', justifyContent: 'center' },
  circleLarge: { width: 40, height: 40, borderRadius: radius.track },
  tile: { width: 30, height: 30, borderRadius: radius.tile, backgroundColor: color.elevated, alignItems: 'center', justifyContent: 'center' },
});
