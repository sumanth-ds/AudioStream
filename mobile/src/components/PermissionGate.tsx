import React from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AudioStreamBridge,
  PermissionStatus,
  requestMicrophonePermission,
  requestNotificationPermission,
} from "../native/AudioStreamBridge";
import { COLORS } from "../theme";

interface PermissionGateProps {
  permissions: PermissionStatus;
  onRefresh: () => void;
}

export const PermissionGate: React.FC<PermissionGateProps> = ({
  permissions,
  onRefresh,
}) => {
  const insets = useSafeAreaInsets();
  const needsNotificationPrompt =
    Platform.OS === "android" && Number(Platform.Version) >= 33;

  const grantedCount =
    (permissions.microphone ? 1 : 0) +
    (needsNotificationPrompt ? (permissions.notifications ? 1 : 0) : 0) +
    (permissions.overlay ? 1 : 0) +
    (permissions.accessibility ? 1 : 0);
  const totalCount = needsNotificationPrompt ? 4 : 3;

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: insets.top + 12,
          paddingBottom: Math.max(insets.bottom, 16),
        },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.brandMark}>
          <Text style={styles.brandMarkText}>AS</Text>
        </View>
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>AudioStream Setup</Text>
          <Text style={styles.subtitle}>
            Grant all mandatory permissions ({grantedCount}/{totalCount}) to use
            the app
          </Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Required Permissions</Text>
          <Text style={styles.cardDesc}>
            AudioStream requires these system permissions on first setup for
            real-time voice capture, background status notification, and global
            floating orb dictation.
          </Text>

          <PermissionItem
            index={1}
            title="Microphone Access"
            description="Capture live speech for real-time transcription & translation."
            granted={permissions.microphone}
            onPress={() => {
              void requestMicrophonePermission().then(onRefresh);
            }}
          />

          {needsNotificationPrompt && (
            <PermissionItem
              index={2}
              title="Notifications"
              description="Show active foreground indicator while streaming audio."
              granted={permissions.notifications}
              onPress={() => {
                void requestNotificationPermission().then(onRefresh);
              }}
            />
          )}

          <PermissionItem
            index={needsNotificationPrompt ? 3 : 2}
            title="Display Over Other Apps"
            description="Show the floating AudioStream orb across all apps."
            granted={permissions.overlay}
            onPress={() => AudioStreamBridge.openOverlaySettings()}
          />

          <PermissionItem
            index={needsNotificationPrompt ? 4 : 3}
            title="Accessibility Service"
            description="Auto-show the orb on text fields and paste dictated text."
            granted={permissions.accessibility}
            onPress={() => AudioStreamBridge.openAccessibilitySettings()}
          />
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable style={styles.refreshBtn} onPress={onRefresh}>
          <Text style={styles.refreshBtnText}>Check Permissions</Text>
        </Pressable>
      </View>
    </View>
  );
};

interface PermissionItemProps {
  index: number;
  title: string;
  description: string;
  granted: boolean;
  onPress: () => void;
}

const PermissionItem: React.FC<PermissionItemProps> = ({
  index,
  title,
  description,
  granted,
  onPress,
}) => (
  <Pressable
    style={[styles.item, granted && styles.itemGranted]}
    onPress={onPress}
  >
    <View style={styles.itemTextWrap}>
      <Text style={styles.itemTitle}>
        {index}. {title}
      </Text>
      <Text style={styles.itemDesc}>{description}</Text>
    </View>
    <View style={[styles.badge, granted ? styles.badgeOk : styles.badgePending]}>
      <Text
        style={[
          styles.badgeText,
          granted ? styles.badgeTextOk : styles.badgeTextPending,
        ]}
      >
        {granted ? "Granted" : "Allow"}
      </Text>
    </View>
  </Pressable>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.phoneBg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderHairline,
  },
  brandMark: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: COLORS.accentIndigoDeep,
    alignItems: "center",
    justifyContent: "center",
  },
  brandMarkText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
  },
  headerTextWrap: {
    flex: 1,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 17,
    fontWeight: "700",
  },
  subtitle: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
  },
  card: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
    borderTopColor: COLORS.borderTopSheen,
    padding: 16,
    gap: 12,
  },
  cardTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: "600",
  },
  cardDesc: {
    color: COLORS.textMuted,
    fontSize: 12.5,
    lineHeight: 18,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    backgroundColor: COLORS.bgElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
    padding: 14,
  },
  itemGranted: {
    borderColor: "rgba(52, 211, 153, 0.35)",
  },
  itemTextWrap: {
    flex: 1,
  },
  itemTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: "600",
  },
  itemDesc: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 3,
    lineHeight: 16,
  },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeOk: {
    backgroundColor: "rgba(52, 211, 153, 0.14)",
    borderColor: "rgba(52, 211, 153, 0.4)",
  },
  badgePending: {
    backgroundColor: "rgba(138, 180, 248, 0.16)",
    borderColor: "rgba(138, 180, 248, 0.45)",
  },
  badgeText: {
    fontSize: 12,
    fontWeight: "600",
  },
  badgeTextOk: {
    color: COLORS.accentEmerald,
  },
  badgeTextPending: {
    color: COLORS.accentIndigo,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderHairline,
  },
  refreshBtn: {
    backgroundColor: COLORS.bgElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
    paddingVertical: 13,
    alignItems: "center",
  },
  refreshBtnText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: "600",
  },
});
