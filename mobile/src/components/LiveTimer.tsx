import { useEffect, useState } from "react";
import { formatDuration } from "@/lib/format";
import { Txt, type TxtProps } from "./Txt";

export interface LiveTimerProps extends Omit<TxtProps, "children"> {
  /** ISO start time. */
  since: string;
  /** Tick every second (shows seconds) or every minute. */
  every?: "second" | "minute";
  prefix?: string;
}

/** Elapsed time since `since`, ticking live. */
export function LiveTimer({ since, every = "minute", prefix = "", ...text }: LiveTimerProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const ms = every === "second" ? 1000 : 60_000;
    // Align minute ticks to the next minute boundary of the elapsed time.
    const start = new Date(since).getTime();
    const firstDelay = every === "second" ? ms : ms - ((Date.now() - start) % ms);
    let interval: ReturnType<typeof setInterval> | undefined;
    const timeout = setTimeout(() => {
      setNow(Date.now());
      interval = setInterval(() => setNow(Date.now()), ms);
    }, firstDelay);
    setNow(Date.now());
    return () => {
      clearTimeout(timeout);
      if (interval) clearInterval(interval);
    };
  }, [since, every]);
  const secs = (now - new Date(since).getTime()) / 1000;
  return (
    <Txt {...text} style={[{ fontVariant: ["tabular-nums"] }, text.style]}>
      {prefix}
      {formatDuration(secs, { withSeconds: every === "second" })}
    </Txt>
  );
}
