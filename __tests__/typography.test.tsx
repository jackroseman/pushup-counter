import React from 'react';
import { StyleSheet, Text as RNText } from 'react-native';
import { act, create, ReactTestRenderer } from 'react-test-renderer';

import { Avatar } from '../src/ui/Avatar';
import { NotAcceptedPill, Pill } from '../src/ui/Pill';
import { RollingNumber, sizerValue } from '../src/ui/RollingNumber';
import { maxDynamicTypeSize } from '../src/ui/dynamicType';
import { Text } from '../src/ui/Text';
import { MAX_FONT_SIZE_MULTIPLIER, color, space, type } from '../src/ui/tokens';
import moduleConfig from '../modules/dynamic-type-cap/expo-module.config.json';

function render(node: React.ReactElement): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(node);
  });
  return renderer;
}

function rnProps(node: React.ReactElement) {
  const renderer = render(node);
  const props = renderer.root.findByType(RNText).props;
  act(() => {
    renderer.unmount();
  });
  return props;
}

describe('font scaling cap', () => {
  it('is Large (1.0): type never grows, but can still shrink', () => {
    expect(MAX_FONT_SIZE_MULTIPLIER).toBe(1);
    expect(rnProps(<Text>Hi</Text>).maxFontSizeMultiplier).toBe(1);
    expect(rnProps(<Text>Hi</Text>).allowFontScaling).not.toBe(false);
  });

  it('applies the same cap on raw text in Pill and Avatar', () => {
    expect(rnProps(<Pill label="Full" />).maxFontSizeMultiplier).toBe(1);
    expect(rnProps(<Avatar name="Maya" />).maxFontSizeMultiplier).toBe(1);
  });

  it('renders the Not accepted pill with that exact label, the cap, and the quieter tight style', () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(<NotAcceptedPill />);
    });
    const text = renderer.root.findByType(RNText);
    expect(text.props.children).toBe('Not accepted');
    expect(text.props.maxFontSizeMultiplier).toBe(1);
    const textStyle = StyleSheet.flatten(text.props.style);
    expect(textStyle.fontSize).toBe(type.micro.fontSize);
    expect(textStyle.fontWeight).toBe('600');
    expect(textStyle.color).toBe(color.amber);
    const pillStyle = StyleSheet.flatten(text.parent?.props.style);
    expect(pillStyle.backgroundColor).toBe(color.fill.amberSoft);
    expect(pillStyle.borderWidth).toBe(0);
    expect(pillStyle.paddingHorizontal).toBe(space.tight);
    expect(pillStyle.paddingVertical).toBe(space.hair);
    act(() => {
      renderer.unmount();
    });
  });
});

describe('hero and display numbers', () => {
  it('do not scale with Dynamic Type', () => {
    expect(rnProps(<Text variant="hero" size={84}>12</Text>).allowFontScaling).toBe(false);
    expect(rnProps(<Text variant="counter">9</Text>).allowFontScaling).toBe(false);
    expect(rnProps(<Avatar name="Maya" />).allowFontScaling).toBe(false);
  });
});

describe('RollingNumber reserved width', () => {
  function labels(value: number, digits?: number) {
    const renderer = render(
      <RollingNumber value={value} digits={digits} render={(n) => <RNText>{String(n)}</RNText>} />,
    );
    const found = renderer.root.findAllByType(RNText).map((node) => String(node.props.children));
    act(() => {
      renderer.unmount();
    });
    return found;
  }

  it('sizes the box with a 3-digit sizer for 1-, 2-, and 3-digit values', () => {
    expect(sizerValue(3)).toBe(888);
    expect(labels(9)).toEqual(['888', '9']);
    expect(labels(10)).toEqual(['888', '10']);
    expect(labels(100)).toEqual(['888', '100']);
  });

  it('can reserve a single digit for the 3-2-1 countdown', () => {
    expect(labels(3, 1)).toEqual(['8', '3']);
  });
});

describe('native control cap', () => {
  it('caps SwiftUI Dynamic Type at Large without a floor, so smaller sizes still shrink', () => {
    expect(maxDynamicTypeSize.$type).toBe('dynamicTypeSize');
    expect(maxDynamicTypeSize.max).toBe('large');
    expect(maxDynamicTypeSize.min).toBeUndefined();
  });

  it('registers an iOS AppDelegate subscriber that caps UIKit windows at Large', () => {
    expect(moduleConfig.apple.appDelegateSubscribers).toEqual(['DynamicTypeCapAppDelegateSubscriber']);
  });
});
