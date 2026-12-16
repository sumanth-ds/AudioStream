import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { RawEventLog } from "../native/AudioStreamBridge";
import { COLORS } from "../theme";

interface EventLogDrawerProps {
  events: RawEventLog[];
  onClear: () => void;
}

export const EventLogDrawer: React.FC<EventLogDrawerProps> = ({
  events,
  onClear,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <View style={styles.card}>
      <Pressable
        style={styles.header}
        onPress={() => setIsOpen((v) => !v)}
      >
        <View style={styles.titleRow}>
          <Text style={styles.chevron}>{isOpen ? "▾" : "▸"}</Text>
          <Text style={styles.title}>WebSocket Event Inspector</Text>
          <View style={styles.countPill}>
            <Text style={styles.countText}>{events.length}</Text>
          </View>
        </View>

        {isOpen && (
          <Pressable
            style={styles.clearBtn}
            onPress={(e) => {
              e.stopPropagation();
              onClear();
            }}
          >
            <Text style={styles.clearText}>Clear</Text>
          </Pressable>
        )}
      </Pressable>

      {isOpen && (
        <ScrollView
          style={styles.list}
          nestedScrollEnabled
          showsVerticalScrollIndicator
        >
          {events.length === 0 ? (
            <Text style={styles.empty}>No events captured yet.</Text>
          ) : (
            events
              .slice()
              .reverse()
              .map((ev) => (
                <View key={ev.id} style={styles.row}>
                  <View
                    style={[
                      styles.dirBadge,
                      ev.direction === "out" ? styles.dirOut : styles.dirIn,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dirText,
                        ev.direction === "out"
                          ? styles.dirTextOut
                          : styles.dirTextIn,
                      ]}
                    >
                      {ev.direction === "out" ? "OUT" : "IN"}
                    </Text>
                  </View>
                  <Text style={styles.eventType} numberOfLines={1}>
                    {ev.type}
                  </Text>
                  <Text style={styles.eventTime}>{ev.timestamp}</Text>
                </View>
              ))
          )}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
    borderTopColor: COLORS.borderTopSheen,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  chevron: {
    color: COLORS.textMuted,
    fontSize: 13,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 13.5,
    fontWeight: "600",
    flexShrink: 1,
  },
  countPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
  },
  countText: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: "600",
  },
  clearBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
  },
  clearText: {
    color: COLORS.textPrimary,
    fontSize: 11,
    fontWeight: "500",
  },
  list: {
    marginTop: 10,
    maxHeight: 160,
  },
  empty: {
    color: COLORS.textMuted,
    fontSize: 12,
    paddingVertical: 8,
    textAlign: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 5,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderHairline,
  },
  dirBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  dirIn: {
    backgroundColor: "rgba(34, 211, 238, 0.14)",
  },
  dirOut: {
    backgroundColor: "rgba(138, 180, 248, 0.16)",
  },
  dirText: {
    fontSize: 10,
    fontWeight: "700",
  },
  dirTextIn: {
    color: COLORS.accentCyan,
  },
  dirTextOut: {
    color: COLORS.accentIndigo,
  },
  eventType: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 11.5,
  },
  eventTime: {
    color: COLORS.textMuted,
    fontSize: 10.5,
  },
});
