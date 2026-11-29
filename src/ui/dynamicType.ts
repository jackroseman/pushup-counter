import { dynamicTypeSize } from '@expo/ui/swift-ui/modifiers';

/**
 * SwiftUI cap matching RFC 0006: type never grows past Large, but xSmall–Medium
 * still shrink. Apply on `Host` (and it cascades to descendants).
 */
export const maxDynamicTypeSize = dynamicTypeSize({ max: 'large' });
