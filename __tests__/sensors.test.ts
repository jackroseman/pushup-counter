/** Capability checks must be safe on every build: older builds lack the newer native functions. */
type Mod = Record<string, unknown>;

function load(mod: Mod, os: 'ios' | 'web' = 'ios') {
  jest.resetModules();
  jest.doMock('react-native', () => ({ Platform: { OS: os } }));
  jest.doMock('../modules/pushup-sensors', () => ({ __esModule: true, default: mod }));
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('../src/sensors') as typeof import('../src/sensors');
}

describe('poseTrackingSupported', () => {
  it('is true on iOS when the native module reports a front camera', () => {
    const s = load({ isPoseTrackingSupported: () => true });
    expect(s.poseTrackingSupported()).toBe(true);
  });

  it('is false when the function is missing', () => {
    const s = load({});
    expect(s.poseTrackingSupported()).toBe(false);
  });

  it('never throws', () => {
    const s = load({
      isPoseTrackingSupported: () => {
        throw new Error('native module missing');
      },
    });
    expect(s.poseTrackingSupported()).toBe(false);
  });

  it('is false off iOS', () => {
    const s = load({ isPoseTrackingSupported: () => true }, 'web');
    expect(s.poseTrackingSupported()).toBe(false);
  });
});

describe('existing capability checks stay safe', () => {
  it('motionSupported is false when the function is missing', () => {
    const s = load({});
    expect(s.motionSupported()).toBe(false);
  });
});
