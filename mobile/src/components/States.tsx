import { ActivityIndicator, View } from "react-native";
import { friendlyError } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import { Button } from "./Button";
import { Txt } from "./Txt";

export interface EmptyStateProps {
  emoji?: string;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ emoji = "🌱", title, message, actionLabel, onAction }: EmptyStateProps) {
  const t = useTheme();
  return (
    <View style={{ alignItems: "center", paddingVertical: t.spacing.xl, paddingHorizontal: t.spacing.lg, gap: t.spacing.sm }}>
      <Txt style={{ fontSize: 40, lineHeight: 48 }}>{emoji}</Txt>
      <Txt variant="heading" align="center">
        {title}
      </Txt>
      {message ? (
        <Txt tone="muted" align="center">
          {message}
        </Txt>
      ) : null}
      {actionLabel && onAction ? (
        <Button title={actionLabel} onPress={onAction} variant="secondary" style={{ marginTop: t.spacing.sm }} />
      ) : null}
    </View>
  );
}

export function ErrorState({ error, onRetry, compact }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const t = useTheme();
  return (
    <View
      accessibilityRole="alert"
      style={{ alignItems: "center", paddingVertical: compact ? t.spacing.md : t.spacing.xl, gap: t.spacing.sm }}
    >
      {compact ? null : <Txt style={{ fontSize: 36, lineHeight: 44 }}>😵‍💫</Txt>}
      <Txt variant={compact ? "caption" : "bodyStrong"} align="center" tone={compact ? "danger" : "default"}>
        {friendlyError(error)}
      </Txt>
      {onRetry ? <Button title="Try again" onPress={onRetry} variant="secondary" size="sm" /> : null}
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: "center", paddingVertical: t.spacing.xl, gap: t.spacing.sm }}>
      <ActivityIndicator color={t.colors.accent} />
      {label ? (
        <Txt variant="caption" tone="muted">
          {label}
        </Txt>
      ) : null}
    </View>
  );
}
