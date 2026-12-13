import { useState } from "react";
import { View } from "react-native";
import type { Office } from "@/lib/types";
import { useTheme } from "@/lib/theme";
import { Button } from "../Button";
import { Card } from "../Card";
import { EmptyState } from "../States";
import { Txt } from "../Txt";
import { OfficeEditor } from "./OfficeEditor";

const MAX_OFFICES = 20;

export function OfficesSection({ offices, onChanged }: { offices: Office[]; onChanged: () => Promise<void> }) {
  const t = useTheme();
  const [editing, setEditing] = useState<Office | "new" | null>(null);
  return (
    <View style={{ gap: t.spacing.sm }}>
      {offices.length === 0 ? (
        <Card>
          <EmptyState emoji="🏢" title="No office yet" message="Add one so check-ins start working." />
        </Card>
      ) : (
        offices.map((o) => (
          <Card key={o.id} onPress={() => setEditing(o)} accessibilityLabel={`Edit ${o.name}`}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md }}>
              <Txt style={{ fontSize: 26, lineHeight: 32 }}>🏢</Txt>
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong">{o.name}</Txt>
                <Txt variant="caption" tone="muted" style={{ fontVariant: ["tabular-nums"] }}>
                  {o.lat.toFixed(5)}, {o.lng.toFixed(5)} · {o.radius_m} m
                </Txt>
              </View>
              <Txt tone="faint">›</Txt>
            </View>
          </Card>
        ))
      )}
      <Button
        title="Add office"
        icon="➕"
        variant="secondary"
        disabled={offices.length >= MAX_OFFICES}
        onPress={() => setEditing("new")}
      />
      {editing ? (
        <OfficeEditor
          office={editing === "new" ? null : editing}
          onDone={(changed) => {
            setEditing(null);
            if (changed) void onChanged();
          }}
        />
      ) : null}
    </View>
  );
}
