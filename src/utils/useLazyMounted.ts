import { useEffect, useState } from 'react';

export function useLazyMounted(active: boolean): boolean {
  const [mounted, setMounted] = useState(active);

  useEffect(() => {
    if (active) setMounted(true);
  }, [active]);

  return mounted || active;
}
