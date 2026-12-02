import React from 'react';
import { StyleSheet, View } from 'react-native';

import { IconButton, Segmented, TabHeader, gutter, space } from '../../ui';
import { Frame } from '../frame';
import type { CompeteSegment, TabProps } from '../types';
import { ChallengesBody, LeagueBody } from './CompeteBodies';

const SEGMENTS = [
  { key: 'league', label: 'League' },
  { key: 'challenges', label: 'Challenges' },
] as const satisfies readonly { key: CompeteSegment; label: string }[];

/**
 * Compete tab: League + Challenges under one segmented control (frames 16, 18, 20).
 * The segment lives in the route params so `league` / `challenges` links pick it.
 */
export function CompeteRoute({ navigation, route }: TabProps<'Compete'>) {
  const segment: CompeteSegment = route.params?.segment ?? 'league';
  return (
    <Frame kind="tab">
      <View style={styles.head}>
        <TabHeader
          title="Compete"
          right={
            <>
              <IconButton icon="people" accessibilityLabel="Friends" onPress={() => navigation.navigate('Friends')} />
              <IconButton icon="plus" accessibilityLabel="New challenge" onPress={() => navigation.navigate('NewBattle')} />
            </>
          }
        />
        <Segmented options={SEGMENTS} value={segment} onChange={(key) => navigation.setParams({ segment: key })} />
      </View>
      {/* Both bodies stay mounted so switching segments keeps their scroll and loaded data. */}
      <View style={[styles.body, segment !== 'league' ? styles.hidden : null]}>
        <LeagueBody navigation={navigation} />
      </View>
      <View style={[styles.body, segment !== 'challenges' ? styles.hidden : null]}>
        <ChallengesBody navigation={navigation} />
      </View>
    </Frame>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: gutter, gap: space.sm },
  body: { flex: 1 },
  hidden: { display: 'none' },
});
