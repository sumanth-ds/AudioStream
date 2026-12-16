import React, { useMemo, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AudioStreamBridge, TranscriptItem } from "../native/AudioStreamBridge";
import { COLORS } from "../theme";

interface TranscriptFeedProps {
  items: TranscriptItem[];
  onClear: () => void;
}

export const TranscriptFeed: React.FC<TranscriptFeedProps> = ({
  items,
  onClear,
}) => {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const [copied, setCopied] = useState(false);

  const speechItems = useMemo(
    () => items.filter((i) => i.role !== "system" && i.text.trim().length > 0),
    [items]
  );

  const { cleanParagraph, isStreaming } = useMemo(() => {
    const hasAssistant = speechItems.some((i) => i.role === "assistant");
    const targetItems = hasAssistant
      ? speechItems.filter((i) => i.role === "assistant")
      : speechItems.filter((i) => i.role === "user");

    const text = targetItems
      .map((i) => i.text.trim())
      .filter(Boolean)
      .join(" ")
      .replace(/\s+([.,!?;:])/g, "$1")
      .replace(/\s{2,}/g, " ")
      .trim();

    const streaming = targetItems.some((i) => !i.isFinal);
    return { cleanParagraph: text, isStreaming: streaming };
  }, [speechItems]);

  const handleCopy = () => {
    if (!cleanParagraph) return;
    AudioStreamBridge.copyToClipboard(cleanParagraph);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleExport = () => {
    if (!cleanParagraph) return;
    void Share.share({
      title: "AudioStream Transcript",
      message: cleanParagraph,
    });
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>Live Transcript</Text>

        <View style={styles.toolbar}>
          <Pressable
            style={[styles.toolBtn, !cleanParagraph && styles.toolBtnDisabled]}
            onPress={handleCopy}
            disabled={!cleanParagraph}
          >
            <Text style={styles.toolBtnText}>
              {copied ? "Copied" : "Copy"}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.toolBtn, !cleanParagraph && styles.toolBtnDisabled]}
            onPress={handleExport}
            disabled={!cleanParagraph}
          >
            <Text style={styles.toolBtnText}>Export</Text>
          </Pressable>
          <Pressable
            style={[
              styles.toolBtn,
              items.length === 0 && styles.toolBtnDisabled,
            ]}
            onPress={onClear}
            disabled={items.length === 0}
          >
            <Text style={styles.toolBtnText}>Clear</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.bodyScroll}
        contentContainerStyle={styles.bodyContent}
        onContentSizeChange={() =>
          scrollRef.current?.scrollToEnd({ animated: true })
        }
        nestedScrollEnabled
      >
        {!cleanParagraph ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>Ready to listen</Text>
            <Text style={styles.emptySubtitle}>
              Tap <Text style={styles.bold}>Connect &amp; Start Mic</Text> below
              and start speaking. Your words will appear here as clean sentences
              ready to copy anywhere.
            </Text>
          </View>
        ) : (
          <Text style={styles.proseText} selectable>
            {cleanParagraph}
            {isStreaming ? " ▍" : ""}
          </Text>
        )}
      </ScrollView>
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
    padding: 14,
    minHeight: 200,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 12,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: "600",
    flexShrink: 1,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  toolBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
  },
  toolBtnDisabled: {
    opacity: 0.4,
  },
  toolBtnText: {
    color: COLORS.textPrimary,
    fontSize: 11.5,
    fontWeight: "500",
  },
  bodyScroll: {
    maxHeight: 240,
  },
  bodyContent: {
    flexGrow: 1,
    justifyContent: "center",
  },
  emptyState: {
    paddingVertical: 22,
    paddingHorizontal: 10,
    alignItems: "center",
  },
  emptyTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 6,
  },
  emptySubtitle: {
    color: COLORS.textMuted,
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: "center",
  },
  bold: {
    color: COLORS.textPrimary,
    fontWeight: "700",
  },
  proseText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    lineHeight: 23,
  },
});
