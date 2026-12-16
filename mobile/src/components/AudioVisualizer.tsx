import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { ConnectionStatus } from "../native/AudioStreamBridge";
import { COLORS } from "../theme";

interface AudioVisualizerProps {
  status: ConnectionStatus;
  micLevel: number;
  isMuted: boolean;
  isSpeechDetected: boolean;
}

export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({
  status,
  micLevel,
  isMuted,
  isSpeechDetected,
}) => {
  const pulseAnim = useRef(new Animated.Value(0)).current;
  const levelAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  useEffect(() => {
    const target = status === "connected" && !isMuted ? micLevel : 0;
    Animated.timing(levelAnim, {
      toValue: target,
      duration: 95,
      useNativeDriver: true,
    }).start();
  }, [micLevel, status, isMuted, levelAnim]);

  let primaryBorder = "rgba(113, 113, 122, 0.5)";
  let secondaryBorder = "rgba(82, 82, 91, 0.35)";
  let coreBg = "rgba(113, 113, 122, 0.14)";
  let dotColor = COLORS.textMuted;

  if (status === "connected") {
    if (isSpeechDetected) {
      primaryBorder = "rgba(16, 185, 129, 0.9)";
      secondaryBorder = "rgba(34, 211, 238, 0.55)";
      coreBg = "rgba(16, 185, 129, 0.22)";
      dotColor = COLORS.accentEmerald;
    } else {
      primaryBorder = "rgba(99, 102, 241, 0.85)";
      secondaryBorder = "rgba(34, 211, 238, 0.45)";
      coreBg = "rgba(99, 102, 241, 0.2)";
      dotColor = COLORS.accentIndigo;
    }
  } else if (status === "connecting") {
    primaryBorder = "rgba(251, 191, 36, 0.75)";
    secondaryBorder = "rgba(138, 180, 248, 0.4)";
    coreBg = "rgba(251, 191, 36, 0.14)";
    dotColor = COLORS.accentAmber;
  } else if (status === "error") {
    primaryBorder = "rgba(244, 63, 94, 0.85)";
    secondaryBorder = "rgba(251, 113, 133, 0.45)";
    coreBg = "rgba(244, 63, 94, 0.18)";
    dotColor = COLORS.accentRose;
  }

  const stateLabel =
    status === "connected"
      ? isMuted
        ? "Muted"
        : isSpeechDetected
          ? "Speech Detected"
          : "Listening..."
      : status === "connecting"
        ? "Handshaking..."
        : status === "error"
          ? "Connection Error"
          : "Standby";

  const outerScale = Animated.add(
    pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1.05] }),
    levelAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 0.28] })
  );

  const innerScale = Animated.add(
    pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1.0, 1.04] }),
    levelAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 0.18] })
  );

  return (
    <View style={styles.card}>
      <View style={styles.orbStage}>
        <Animated.View
          style={[
            styles.outerRing,
            {
              borderColor: secondaryBorder,
              transform: [{ scale: outerScale }],
            },
          ]}
        />
        <Animated.View
          style={[
            styles.innerRing,
            {
              borderColor: primaryBorder,
              backgroundColor: coreBg,
              transform: [{ scale: innerScale }],
            },
          ]}
        />
      </View>

      <View style={styles.labelPill}>
        <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
        <Text style={styles.labelText}>{stateLabel}</Text>
      </View>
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
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  orbStage: {
    width: 112,
    height: 112,
    alignItems: "center",
    justifyContent: "center",
  },
  outerRing: {
    position: "absolute",
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1.5,
  },
  innerRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
  },
  labelPill: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  labelText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: "600",
  },
});
