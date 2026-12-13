import { useMutation } from "@tanstack/react-query";
import * as Location from "expo-location";
import { useState } from "react";
import { Alert, Modal, ScrollView, View } from "react-native";
import { api } from "@/lib/api";
import { friendlyError } from "@/lib/format";
import type { Office } from "@/lib/types";
import { useTheme } from "@/lib/theme";
import { Button } from "../Button";
import { Card } from "../Card";
import { Banner } from "../Screen";
import { Stepper } from "../Stepper";
import { TextField } from "../TextField";
import { Txt } from "../Txt";

const MIN_R = 100;
const MAX_R = 1000;

const parseCoord = (s: string) => {
  const n = Number(s.trim().replace(",", "."));
  return s.trim() !== "" && Number.isFinite(n) ? n : null;
};

/** Create (office = null) or edit an office. Calls `onDone(true)` after a change. */
export function OfficeEditor({ office, onDone }: { office: Office | null; onDone: (changed: boolean) => void }) {
  const t = useTheme();
  const [name, setName] = useState(office?.name ?? "");
  const [lat, setLat] = useState(office ? String(office.lat) : "");
  const [lng, setLng] = useState(office ? String(office.lng) : "");
  const [radius, setRadius] = useState(office?.radius_m ?? 150);
  const [locating, setLocating] = useState(false);

  const latN = parseCoord(lat);
  const lngN = parseCoord(lng);
  const latOk = latN != null && latN >= -90 && latN <= 90;
  const lngOk = lngN != null && lngN >= -180 && lngN <= 180;
  const valid = name.trim().length > 0 && latOk && lngOk;

  const save = useMutation({
    mutationFn: () => api.upsertOffice({ id: office?.id ?? null, name: name.trim(), lat: latN!, lng: lngN!, radius_m: radius }),
    onSuccess: () => onDone(true),
  });
  const remove = useMutation({
    mutationFn: () => api.deleteOffice(office!.id),
    onSuccess: () => onDone(true),
  });

  async function useHere() {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        Alert.alert("Location needed", "Allow location to drop the office pin where you're standing.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
      setLat(pos.coords.latitude.toFixed(6));
      setLng(pos.coords.longitude.toFixed(6));
      if (pos.coords.accuracy != null && pos.coords.accuracy > 50) {
        Alert.alert("Rough fix", `Accuracy is about ${Math.round(pos.coords.accuracy)} m. Try again near a window for a better pin.`);
      }
    } catch (e) {
      Alert.alert("Couldn't get your location", e instanceof Error ? e.message : "Please try again.");
    } finally {
      setLocating(false);
    }
  }

  function confirmDelete() {
    Alert.alert(`Delete ${office?.name}?`, "All visits at this office are deleted too. This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => remove.mutate() },
    ]);
  }

  const error = save.error ?? remove.error;

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => onDone(false)}>
      <ScrollView
        style={{ flex: 1, backgroundColor: t.colors.bg }}
        contentContainerStyle={{ padding: t.spacing.lg, gap: t.spacing.lg, paddingBottom: t.spacing.xxxl }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Txt variant="title">{office ? "Edit office" : "New office"}</Txt>
          <Button title="Cancel" variant="ghost" size="sm" onPress={() => onDone(false)} />
        </View>
        <Card style={{ gap: t.spacing.md }}>
          <TextField label="Name" value={name} onChangeText={setName} placeholder="HQ" maxLength={40} />
          <Button
            title="Use my current location"
            icon="📍"
            variant="secondary"
            loading={locating}
            onPress={useHere}
          />
          <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
            <TextField
              label="Latitude"
              value={lat}
              onChangeText={setLat}
              keyboardType="numbers-and-punctuation"
              placeholder="25.2048"
              error={lat && !latOk ? "−90 to 90" : null}
            />
            <TextField
              label="Longitude"
              value={lng}
              onChangeText={setLng}
              keyboardType="numbers-and-punctuation"
              placeholder="55.2708"
              error={lng && !lngOk ? "−180 to 180" : null}
            />
          </View>
          <Stepper
            label="Radius"
            display={`${radius} m`}
            onDecrement={() => setRadius((r) => Math.max(MIN_R, r - 50))}
            onIncrement={() => setRadius((r) => Math.min(MAX_R, r + 50))}
            canDecrement={radius > MIN_R}
            canIncrement={radius < MAX_R}
          />
          <Txt variant="caption" tone="muted">
            150 m works for most buildings. iOS is unreliable below 100 m.
          </Txt>
        </Card>
        <Banner
          emoji="🔒"
          tone="accent"
          text="Only the office pin is stored. Members' phones check it on-device; nobody's location is ever sent."
        />
        {error ? <Banner emoji="🙅" tone="danger" text={friendlyError(error)} /> : null}
        <Button title="Save office" size="lg" disabled={!valid} loading={save.isPending} onPress={() => save.mutate()} />
        {office ? (
          <Button title="Delete office" variant="danger" loading={remove.isPending} onPress={confirmDelete} />
        ) : null}
      </ScrollView>
    </Modal>
  );
}
