import {
  DEV_BUNDLE_ID,
  PRODUCTION_BUNDLE_ID,
  isPoseDebugOverlayEnabled,
  poseDebugReadoutLines,
  poseJointReadout,
} from '../src/session/poseDebugOverlay';
import { poseAt } from './helpers/poseAt';

describe('isPoseDebugOverlayEnabled', () => {
  it('is false for the production app, bundle, and channel', () => {
    expect(isPoseDebugOverlayEnabled({ applicationId: PRODUCTION_BUNDLE_ID })).toBe(false);
    expect(isPoseDebugOverlayEnabled({ bundleIdentifier: PRODUCTION_BUNDLE_ID })).toBe(false);
    expect(isPoseDebugOverlayEnabled({ applicationId: PRODUCTION_BUNDLE_ID, channel: 'production' })).toBe(false);
    expect(isPoseDebugOverlayEnabled({ applicationId: PRODUCTION_BUNDLE_ID, channel: 'development' })).toBe(false);
    expect(isPoseDebugOverlayEnabled({ channel: 'production', appName: 'Pushup Dev' })).toBe(false);
    expect(isPoseDebugOverlayEnabled({ applicationId: DEV_BUNDLE_ID, channel: 'production' })).toBe(false);
  });

  it('is false when the install cannot be identified', () => {
    expect(isPoseDebugOverlayEnabled({})).toBe(false);
  });

  it('is true for Pushup Dev builds and preview OTA channels', () => {
    expect(isPoseDebugOverlayEnabled({ applicationId: DEV_BUNDLE_ID })).toBe(true);
    expect(isPoseDebugOverlayEnabled({ bundleIdentifier: DEV_BUNDLE_ID, channel: 'development' })).toBe(true);
    expect(isPoseDebugOverlayEnabled({ channel: 'preview-rfc-0021' })).toBe(true);
    expect(isPoseDebugOverlayEnabled({ appName: 'Pushup Dev' })).toBe(true);
  });
});

describe('pose debug readout', () => {
  it('reports 4/4 when both shoulders and both wrists are visible', () => {
    expect(poseJointReadout(poseAt(0))).toBe('4/4');
  });

  it('names the missing counting joints', () => {
    expect(poseJointReadout(poseAt(0, { wrists: false }))).toBe('left wrist, right wrist');
    expect(poseJointReadout({ ...poseAt(0), leftShoulder: null })).toBe('left shoulder');
  });

  it('formats the live counting numbers', () => {
    expect(
      poseDebugReadoutLines({
        drop: 0.48,
        currentSpan: 0.14,
        topSpan: 0.27,
        state: 'down',
        joints: '4/4',
      }),
    ).toEqual(['Drop 48%', 'Span 0.14 / 0.27', 'down · 4/4', 'Good ≥30% · Full ≥45%']);
  });
});
