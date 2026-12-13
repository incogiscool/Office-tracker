import { useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";

/** Calls `onForeground` when the app returns to the foreground (not on first mount). */
export function useAppForeground(onForeground: () => void): void {
  const cb = useRef(onForeground);
  useEffect(() => {
    cb.current = onForeground;
  });
  useEffect(() => {
    let prev: AppStateStatus | string | null | undefined = AppState.currentState;
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active" && prev !== "active") cb.current();
      prev = next;
    });
    return () => sub.remove();
  }, []);
}
