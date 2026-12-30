import { useEffect, useRef, useState } from 'react';
import { copyTextToClipboard } from '../utils/browserActions';

/**
 * Manages transient clipboard copy confirmation state with automatic timer
 * cancellation on rapid retries and component unmount.
 */
export function useCopyFeedback<T extends string | boolean = string>(
  resetMs = 1500
): [T | null, (key: T, text: string) => Promise<boolean>] {
  const [copiedKey, setCopiedKey] = useState<T | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const triggerCopy = async (key: T, text: string): Promise<boolean> => {
    const ok = await copyTextToClipboard(text);
    if (ok && isMountedRef.current) {
      if (timerRef.current) clearTimeout(timerRef.current);
      setCopiedKey(key);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (isMountedRef.current) setCopiedKey(null);
      }, resetMs);
    }
    return ok;
  };

  return [copiedKey, triggerCopy];
}
