// Name + emoji avatar fields, shared by onboarding and settings.
import { Pressable, View } from "react-native";
import { Txt } from "@/components/Txt";
import { useTheme } from "./theme";

export const AVATAR_EMOJIS = [
  "🙂", "😎", "🤓", "🦊", "🐼", "🐯", "🦁", "🐸",
  "🐙", "🦄", "🐝", "🦉", "🐓", "🦖", "🐳", "🐧",
  "🔥", "⚡️", "🌵", "🍕", "☕️", "🚀", "🎧", "🏋️",
] as const;

export const NAME_MAX = 30;

export function validName(name: string): boolean {
  const n = name.trim();
  return n.length >= 1 && n.length <= NAME_MAX;
}

export function EmojiPicker({ value, onChange }: { value: string; onChange: (emoji: string) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
      {AVATAR_EMOJIS.map((e) => {
        const selected = e === value;
        return (
          <Pressable
            key={e}
            accessibilityRole="button"
            accessibilityLabel={`Avatar ${e}`}
            accessibilityState={{ selected }}
            onPress={() => onChange(e)}
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: selected ? t.colors.accentSoft : t.colors.surfaceAlt,
              borderWidth: 2,
              borderColor: selected ? t.colors.accent : "transparent",
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Txt style={{ fontSize: 22, lineHeight: 28 }}>{e}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}
