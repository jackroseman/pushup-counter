import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';

import { PendingNamesRow } from '../src/ui/PendingNamesRow';
import { NotAcceptedPill } from '../src/ui/Pill';
import { Text } from '../src/ui/Text';

function render(node: React.ReactElement): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(node);
  });
  return renderer;
}

describe('PendingNamesRow', () => {
  it('places the Not accepted pill before the opponent names', () => {
    const renderer = render(<PendingNamesRow names="Brett Roseman, lizzy" pending />);
    const row = renderer.root.findByType(PendingNamesRow);
    const view = row.children[0] as ReactTestRenderer['root'];
    const kids = (Array.isArray(view.props.children) ? view.props.children : [view.props.children]).filter(Boolean);
    expect(kids).toHaveLength(2);
    expect(kids[0].type).toBe(NotAcceptedPill);
    expect(kids[1].type).toBe(Text);
    expect(kids[1].props.children).toBe('Brett Roseman, lizzy');
    expect(kids[1].props.numberOfLines).toBe(1);
    act(() => {
      renderer.unmount();
    });
  });

  it('renders only the pill when a pending row has no names', () => {
    const renderer = render(<PendingNamesRow names="" pending />);
    expect(renderer.root.findByType(NotAcceptedPill)).toBeTruthy();
    expect(renderer.root.findAllByType(Text).filter((n) => n.props.children !== 'Not accepted')).toHaveLength(0);
    act(() => {
      renderer.unmount();
    });
  });

  it('renders nothing when there is no name and the row is not pending', () => {
    const renderer = render(<PendingNamesRow names="" pending={false} />);
    expect(renderer.root.findAllByType(NotAcceptedPill)).toHaveLength(0);
    expect(renderer.root.findAllByType(Text)).toHaveLength(0);
    act(() => {
      renderer.unmount();
    });
  });
});
