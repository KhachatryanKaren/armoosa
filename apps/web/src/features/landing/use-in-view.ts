import { useEffect, useRef, useState } from 'react';

/** Whether enough of an element is on the screen. */
export function useInView<T extends Element>(share: number) {
  const ref = useRef<T>(null);
  const [isInView, setIsInView] = useState(false);
  useEffect(() => {
    if (ref.current === null) {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setIsInView(entry?.isIntersecting ?? false),
      { threshold: share },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [share]);
  return { ref, isInView };
}
