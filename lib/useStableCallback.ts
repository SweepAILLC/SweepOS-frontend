import { useCallback, useLayoutEffect, useRef } from 'react';

const useIsoLayoutEffect = typeof window === 'undefined' ? () => {} : useLayoutEffect;

/**
 * A function whose identity never changes but always runs the latest `fn`.
 *
 * Pass these to memoized children (list rows, cards, columns) instead of inline
 * arrows or plain functions declared in the render body: a new function each
 * render makes React.memo see changed props and re-render every row.
 * Only call the returned function from events/effects, not during render.
 */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  useIsoLayoutEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: A) => ref.current(...args), []);
}
