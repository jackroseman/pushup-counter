import { useEffect, useState } from 'react';

export function useFocusNow(navigation: { addListener: (event: 'focus', cb: () => void) => () => void }): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => navigation.addListener('focus', () => setNow(Date.now())), [navigation]);
  return now;
}
