import { View } from "react-native";
import { avatarColor, useTheme } from "@/lib/theme";
import { Txt } from "./Txt";

export interface AvatarProps {
  emoji: string;
  /** Stable id used to pick the background colour. */
  seed: string;
  size?: number;
  /** Green "in office" dot. */
  online?: boolean;
  ringColor?: string;
}

export function Avatar({ emoji, seed, size = 40, online, ringColor }: AvatarProps) {
  const t = useTheme();
  const dot = Math.max(10, Math.round(size * 0.28));
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: avatarColor(seed),
          alignItems: "center",
          justifyContent: "center",
          borderWidth: ringColor ? 3 : 0,
          borderColor: ringColor,
        }}
      >
        <Txt style={{ fontSize: size * 0.5, lineHeight: size * 0.62 }} accessible={false}>
          {emoji || "🙂"}
        </Txt>
      </View>
      {online ? (
        <View
          accessibilityLabel="In the office"
          style={{
            position: "absolute",
            right: -1,
            bottom: -1,
            width: dot,
            height: dot,
            borderRadius: dot / 2,
            backgroundColor: t.colors.success,
            borderWidth: 2,
            borderColor: t.colors.surface,
          }}
        />
      ) : null}
    </View>
  );
}
