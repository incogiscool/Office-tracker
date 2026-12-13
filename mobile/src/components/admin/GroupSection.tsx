import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import { friendlyError, isValidTimeZone, weekdayShort, workDaysLabel } from "@/lib/format";
import type { Group } from "@/lib/types";
import { useTheme } from "@/lib/theme";
import { Button } from "../Button";
import { Card } from "../Card";
import { Pill } from "../Pill";
import { Txt } from "../Txt";
import { TextField } from "../TextField";

const ZONES = ["Asia/Dubai", "Asia/Riyadh", "Europe/London", "Europe/Paris", "America/New_York"];
const PRESETS: { label: string; days: number[] }[] = [
  { label: "Mon–Fri", days: [1, 2, 3, 4, 5] },
  { label: "Sun–Thu", days: [7, 1, 2, 3, 4] },
];

export function GroupSection({ group, onSaved }: { group: Group; onSaved: () => Promise<void> }) {
  const t = useTheme();
  const [name, setName] = useState(group.name);
  const [tz, setTz] = useState(group.timezone);
  const [days, setDays] = useState<number[]>(group.work_days);
  const tzOk = isValidTimeZone(tz.trim());
  const nameOk = name.trim().length > 0;
  const dirty =
    name.trim() !== group.name ||
    tz.trim() !== group.timezone ||
    [...days].sort().join() !== [...group.work_days].sort().join();

  const save = useMutation({
    mutationFn: () => api.updateGroup(name.trim(), tz.trim(), [...days].sort((a, b) => a - b)),
    onSuccess: onSaved,
  });

  const toggle = (d: number) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));

  return (
    <Card style={{ gap: t.spacing.md }}>
      <TextField label="Group name" value={name} onChangeText={setName} maxLength={40} error={nameOk ? null : "Give it a name"} />
      <TextField
        label="Time zone"
        value={tz}
        onChangeText={setTz}
        autoCapitalize="none"
        autoCorrect={false}
        error={tzOk ? null : "Not a time zone this phone knows (e.g. Asia/Dubai)"}
        hint="Days, streaks and titles use this clock."
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {ZONES.map((z) => (
          <Pill key={z} label={z} selected={z === tz} onPress={() => setTz(z)} />
        ))}
      </View>
      <Txt variant="micro" tone="muted">
        Work days · {workDaysLabel(days)}
      </Txt>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {[1, 2, 3, 4, 5, 6, 7].map((d) => (
          <Pill key={d} label={weekdayShort(d)} selected={days.includes(d)} onPress={() => toggle(d)} />
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {PRESETS.map((p) => (
          <Pill key={p.label} label={p.label} tone="success" onPress={() => setDays(p.days)} />
        ))}
      </View>
      {save.error ? (
        <Txt variant="caption" tone="danger">
          {friendlyError(save.error)}
        </Txt>
      ) : null}
      <Button
        title={save.isSuccess && !dirty ? "Saved" : "Save group"}
        disabled={!dirty || !tzOk || !nameOk || days.length === 0}
        loading={save.isPending}
        onPress={() => save.mutate()}
      />
    </Card>
  );
}
