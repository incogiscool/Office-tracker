import { TextInput, View, type TextInputProps } from "react-native";
import { useTheme } from "@/lib/theme";
import { Txt } from "./Txt";

export interface TextFieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string | null;
}

export function TextField({ label, hint, error, style, ...input }: TextFieldProps) {
  const t = useTheme();
  return (
    <View style={{ gap: 4, flex: 1 }}>
      <Txt variant="micro" tone="muted">
        {label}
      </Txt>
      <TextInput
        placeholderTextColor={t.colors.textFaint}
        accessibilityLabel={label}
        {...input}
        style={[
          t.type.body,
          {
            color: t.colors.text,
            backgroundColor: t.colors.surfaceAlt,
            borderRadius: t.radii.sm,
            paddingHorizontal: t.spacing.md,
            paddingVertical: 10,
            borderWidth: 1,
            borderColor: error ? t.colors.danger : "transparent",
          },
          style,
        ]}
      />
      {error ? (
        <Txt variant="caption" tone="danger">
          {error}
        </Txt>
      ) : hint ? (
        <Txt variant="caption" tone="faint">
          {hint}
        </Txt>
      ) : null}
    </View>
  );
}
