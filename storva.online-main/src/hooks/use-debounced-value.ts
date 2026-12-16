import { useEffect, useState } from "react";

/**
 * Delays updating rapidly changing values (such as color picker drags or slider input)
 * so heavy preview trees re-render smoothly without blocking UI responsiveness.
 */
export function useDebouncedValue<T>(value: T, delayMs = 160): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
