import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import { Modal, ScrollView, View } from "react-native";
import { api } from "@/lib/api";
import { addDays, dayLabel, formatDuration, friendlyError, minutesToClock, zonedTimeToIso } from "@/lib/format";
import type { Office } from "@/lib/types";
import { useTheme } from "@/lib/theme";
import { Button } from "../Button";
import { Card } from "../Card";
import { PillPicker } from "../Pill";
import { Banner, Section } from "../Screen";
import { Stepper } from "../Stepper";
import { Txt } from "../Txt";
import { VISIT_KEYS } from "../today/useManualCheck";

const MIN_SECONDS = 3 * 60;
const MAX_SECONDS = 16 * 3600;
const MAX_DAYS_BACK = 6;

export interface AddVisitSheetProps {
  visible: boolean;
  onClose: () => void;
  offices: Office[];
  timeZone: string;
  today: string;
}

export function AddVisitSheet({ visible, onClose, offices, timeZone, today }: AddVisitSheetProps) {
  const t = useTheme();
  const qc = useQueryClient();
  const [officeId, setOfficeId] = useState<string | undefined>(offices[0]?.id);
  const [daysBack, setDaysBack] = useState(0);
  const [startMin, setStartMin] = useState(9 * 60);
  const [endMin, setEndMin] = useState(18 * 60);

  const day = addDays(today, -daysBack);
  const office = offices.find((o) => o.id === officeId) ?? offices[0];
  const enteredAt = zonedTimeToIso(day, startMin, timeZone);
  const exitedAt = zonedTimeToIso(day, endMin, timeZone);
  const seconds = (endMin - startMin) * 60;
  const inFuture = new Date(exitedAt).getTime() > Date.now();
  const problem =
    seconds < MIN_SECONDS
      ? "Leave time must be at least 3 min after arrival."
      : seconds > MAX_SECONDS
        ? "A visit can be at most 16 h."
        : inFuture
          ? "That's in the future. Pick an earlier time."
          : null;

  const save = useMutation({
    mutationFn: () => api.addManualVisit(office!.id, enteredAt, exitedAt),
    onSuccess: async () => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await Promise.all(VISIT_KEYS.map((queryKey) => qc.invalidateQueries({ queryKey })));
      close();
    },
    onError: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}),
  });

  function close() {
    save.reset();
    onClose();
  }

  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const setStart = (v: number) => setStartMin(clamp(v, 0, 1439));
  const setEnd = (v: number) => setEndMin(clamp(v, 1, 1439 + 16 * 60));
  const endLabel = `${minutesToClock(endMin)}${endMin >= 1440 ? " +1" : ""}`;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <ScrollView
        style={{ flex: 1, backgroundColor: t.colors.bg }}
        contentContainerStyle={{ padding: t.spacing.lg, gap: t.spacing.lg, paddingBottom: t.spacing.xxxl }}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Txt variant="title">Add missed visit</Txt>
          <Button title="Cancel" variant="ghost" size="sm" onPress={close} />
        </View>
        <Banner
          emoji="✏️"
          tone="accent"
          text="For when your phone died or tracking missed you. Max 2 fixes a week. Edited days show ✏️ on the board and don't count for first in, last out or badges."
        />

        {offices.length > 1 ? (
          <Section title="Office">
            <PillPicker
              options={offices.map((o) => ({ value: o.id, label: o.name }))}
              value={office?.id ?? ""}
              onChange={setOfficeId}
            />
          </Section>
        ) : null}

        <Card style={{ gap: t.spacing.lg }}>
          <Stepper
            label="Day"
            display={dayLabel(day, today)}
            onDecrement={() => setDaysBack((d) => Math.min(MAX_DAYS_BACK, d + 1))}
            onIncrement={() => setDaysBack((d) => Math.max(0, d - 1))}
            canDecrement={daysBack < MAX_DAYS_BACK}
            canIncrement={daysBack > 0}
          />
          <Stepper
            label="Arrived"
            display={minutesToClock(startMin)}
            onDecrement={() => setStart(startMin - 15)}
            onIncrement={() => setStart(startMin + 15)}
            onBigDecrement={() => setStart(startMin - 60)}
            onBigIncrement={() => setStart(startMin + 60)}
          />
          <Stepper
            label="Left"
            display={endLabel}
            onDecrement={() => setEnd(endMin - 15)}
            onIncrement={() => setEnd(endMin + 15)}
            onBigDecrement={() => setEnd(endMin - 60)}
            onBigIncrement={() => setEnd(endMin + 60)}
          />
          <Txt variant="caption" tone="muted" align="center">
            − / + move 15 min · −− / ++ move 1 h
          </Txt>
        </Card>

        <View style={{ alignItems: "center", gap: 4 }}>
          <Txt variant="display">{seconds > 0 ? formatDuration(seconds) : "—"}</Txt>
          <Txt tone="muted">{office ? `at ${office.name}` : "No office set up yet"}</Txt>
        </View>

        {problem ? <Banner emoji="⚠️" text={problem} /> : null}
        {save.error ? <Banner emoji="🙅" tone="danger" text={friendlyError(save.error)} /> : null}

        <Button
          title="Save visit"
          size="lg"
          disabled={!office || !!problem}
          loading={save.isPending}
          onPress={() => save.mutate()}
        />
      </ScrollView>
    </Modal>
  );
}
