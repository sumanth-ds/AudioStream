import React, { useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ConnectionStatus, SessionMode } from "../native/AudioStreamBridge";
import { COLORS } from "../theme";
import { inspectJwt } from "../utils/jwt";

interface SettingsModalProps {
  visible: boolean;
  onClose: () => void;
  token: string;
  onTokenChange: (value: string) => void;
  model: string;
  onModelChange: (value: string) => void;
  mode: SessionMode;
  onModeChange: (value: SessionMode) => void;
  transcriptionModel: string;
  onTranscriptionModelChange: (value: string) => void;
  inputLanguage: string;
  onInputLanguageChange: (value: string) => void;
  targetLanguage: string;
  onTargetLanguageChange: (value: string) => void;
  status: ConnectionStatus;
  isMuted: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onToggleMute: () => void;
  errorMessage: string | null;
}

const SESSION_MODES: { value: SessionMode; label: string }[] = [
  { value: "transcription", label: "Transcription Only" },
  { value: "translate", label: "Live Translate (Multilingual)" },
  { value: "assistant", label: "Two-Way Voice + Transcript" },
];

const TRANSCRIPTION_MODELS = [
  { value: "gpt-4o-transcribe", label: "gpt-4o-transcribe (Best Multilingual)" },
  { value: "gpt-4o-mini-transcribe", label: "gpt-4o-mini-transcribe (Fast)" },
  { value: "whisper-1", label: "whisper-1" },
];

const SPOKEN_LANGUAGES = [
  { value: "auto", label: "Auto-Detect (Multilingual)" },
  { value: "en", label: "English (en)" },
  { value: "hi", label: "Hindi (hi)" },
  { value: "te", label: "Telugu (te)" },
  { value: "ta", label: "Tamil (ta)" },
  { value: "kn", label: "Kannada (kn)" },
  { value: "ml", label: "Malayalam (ml)" },
  { value: "es", label: "Spanish (es)" },
  { value: "fr", label: "French (fr)" },
  { value: "de", label: "German (de)" },
  { value: "ja", label: "Japanese (ja)" },
  { value: "zh", label: "Chinese (zh)" },
  { value: "ar", label: "Arabic (ar)" },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  visible,
  onClose,
  token,
  onTokenChange,
  model,
  onModelChange,
  mode,
  onModeChange,
  transcriptionModel,
  onTranscriptionModelChange,
  inputLanguage,
  onInputLanguageChange,
  targetLanguage,
  onTargetLanguageChange,
  status,
  isMuted,
  onConnect,
  onDisconnect,
  onToggleMute,
  errorMessage,
}) => {
  const insets = useSafeAreaInsets();
  const [showToken, setShowToken] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<
    "mode" | "stt" | "lang" | null
  >(null);

  const jwtInfo = useMemo(() => inspectJwt(token), [token]);
  const isBusy = status === "connecting" || status === "connected";

  const selectedModeLabel =
    SESSION_MODES.find((m) => m.value === mode)?.label ?? mode;
  const selectedSttLabel =
    TRANSCRIPTION_MODELS.find((m) => m.value === transcriptionModel)?.label ??
    transcriptionModel;
  const selectedLangLabel =
    SPOKEN_LANGUAGES.find((l) => l.value === inputLanguage)?.label ??
    inputLanguage;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable style={styles.backdropDismiss} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 16) },
          ]}
        >
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Settings</Text>
            <Pressable style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeBtnText}>✕</Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.panelCard}>
              <View style={styles.panelHeader}>
                <Text style={styles.panelTitle}>Connection &amp; Auth</Text>
                <View
                  style={[
                    styles.statusPill,
                    status === "connected" && styles.statusPillConnected,
                    status === "error" && styles.statusPillError,
                  ]}
                >
                  <Text style={styles.statusPillText}>
                    {status.toUpperCase()}
                  </Text>
                </View>
              </View>

              <Text style={styles.label}>Bearer JWT Token</Text>
              <View style={styles.inputWithAction}>
                <TextInput
                  style={[styles.input, styles.inputFlex]}
                  value={token}
                  onChangeText={onTokenChange}
                  secureTextEntry={!showToken}
                  placeholder="Paste eyJhbGci... or Bearer eyJhbGci..."
                  placeholderTextColor={COLORS.textMuted}
                  editable={!isBusy}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <Pressable
                  style={styles.eyeBtn}
                  onPress={() => setShowToken((v) => !v)}
                >
                  <Text style={styles.eyeBtnText}>
                    {showToken ? "Hide" : "Show"}
                  </Text>
                </Pressable>
              </View>

              {token.trim().length > 0 && (
                <View
                  style={[
                    styles.jwtBadge,
                    !jwtInfo.validFormat || jwtInfo.isExpired
                      ? styles.jwtBadgeWarn
                      : styles.jwtBadgeOk,
                  ]}
                >
                  <Text
                    style={[
                      styles.jwtBadgeText,
                      !jwtInfo.validFormat || jwtInfo.isExpired
                        ? styles.jwtTextWarn
                        : styles.jwtTextOk,
                    ]}
                  >
                    {jwtInfo.validFormat
                      ? `${jwtInfo.email ?? jwtInfo.sub ?? "Valid JWT"}${
                          jwtInfo.expiresAtLabel
                            ? jwtInfo.isExpired
                              ? ` · Expired (${jwtInfo.expiresAtLabel})`
                              : ` · Expires ${jwtInfo.expiresAtLabel}`
                            : ""
                        }`
                      : "Invalid JWT format (expected 3 dot-separated segments)"}
                  </Text>
                </View>
              )}

              <View style={styles.fieldRow}>
                <View style={styles.fieldHalf}>
                  <Text style={styles.label}>Realtime Model</Text>
                  <TextInput
                    style={styles.input}
                    value={model}
                    onChangeText={onModelChange}
                    editable={!isBusy}
                    placeholder="gpt-realtime-2.1"
                    placeholderTextColor={COLORS.textMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </View>

                <View style={styles.fieldHalf}>
                  <Text style={styles.label}>Session Mode</Text>
                  <Pressable
                    style={[styles.selectBox, isBusy && styles.disabledBox]}
                    onPress={() =>
                      !isBusy &&
                      setOpenDropdown((v) => (v === "mode" ? null : "mode"))
                    }
                  >
                    <Text style={styles.selectText} numberOfLines={1}>
                      {selectedModeLabel}
                    </Text>
                    <Text style={styles.selectArrow}>▾</Text>
                  </Pressable>
                </View>
              </View>

              {openDropdown === "mode" && (
                <View style={styles.dropdownMenu}>
                  {SESSION_MODES.map((opt) => (
                    <Pressable
                      key={opt.value}
                      style={[
                        styles.dropdownItem,
                        mode === opt.value && styles.dropdownItemActive,
                      ]}
                      onPress={() => {
                        onModeChange(opt.value);
                        setOpenDropdown(null);
                      }}
                    >
                      <Text style={styles.dropdownItemText}>{opt.label}</Text>
                    </Pressable>
                  ))}
                </View>
              )}

              <View style={styles.fieldRow}>
                <View style={styles.fieldHalf}>
                  <Text style={styles.label}>Transcription Model</Text>
                  <Pressable
                    style={[styles.selectBox, isBusy && styles.disabledBox]}
                    onPress={() =>
                      !isBusy &&
                      setOpenDropdown((v) => (v === "stt" ? null : "stt"))
                    }
                  >
                    <Text style={styles.selectText} numberOfLines={1}>
                      {selectedSttLabel}
                    </Text>
                    <Text style={styles.selectArrow}>▾</Text>
                  </Pressable>
                </View>

                <View style={styles.fieldHalf}>
                  <Text style={styles.label}>Spoken Language</Text>
                  <Pressable
                    style={[styles.selectBox, isBusy && styles.disabledBox]}
                    onPress={() =>
                      !isBusy &&
                      setOpenDropdown((v) => (v === "lang" ? null : "lang"))
                    }
                  >
                    <Text style={styles.selectText} numberOfLines={1}>
                      {selectedLangLabel}
                    </Text>
                    <Text style={styles.selectArrow}>▾</Text>
                  </Pressable>
                </View>
              </View>

              {openDropdown === "stt" && (
                <View style={styles.dropdownMenu}>
                  {TRANSCRIPTION_MODELS.map((opt) => (
                    <Pressable
                      key={opt.value}
                      style={[
                        styles.dropdownItem,
                        transcriptionModel === opt.value &&
                          styles.dropdownItemActive,
                      ]}
                      onPress={() => {
                        onTranscriptionModelChange(opt.value);
                        setOpenDropdown(null);
                      }}
                    >
                      <Text style={styles.dropdownItemText}>{opt.label}</Text>
                    </Pressable>
                  ))}
                </View>
              )}

              {openDropdown === "lang" && (
                <View style={styles.dropdownMenu}>
                  {SPOKEN_LANGUAGES.map((opt) => (
                    <Pressable
                      key={opt.value}
                      style={[
                        styles.dropdownItem,
                        inputLanguage === opt.value &&
                          styles.dropdownItemActive,
                      ]}
                      onPress={() => {
                        onInputLanguageChange(opt.value);
                        setOpenDropdown(null);
                      }}
                    >
                      <Text style={styles.dropdownItemText}>{opt.label}</Text>
                    </Pressable>
                  ))}
                </View>
              )}

              {mode === "translate" && (
                <View>
                  <Text style={styles.label}>Translate Output To</Text>
                  <TextInput
                    style={styles.input}
                    value={targetLanguage}
                    onChangeText={onTargetLanguageChange}
                    editable={!isBusy}
                    placeholder="English"
                    placeholderTextColor={COLORS.textMuted}
                  />
                </View>
              )}

              {errorMessage && (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorText}>{errorMessage}</Text>
                </View>
              )}

              <View style={styles.actionRow}>
                {status === "connected" || status === "connecting" ? (
                  <Pressable
                    style={[styles.btn, styles.btnDanger, styles.btnFlex]}
                    onPress={onDisconnect}
                  >
                    <Text style={styles.btnText}>
                      {status === "connecting" ? "Cancel" : "Disconnect"}
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    style={[
                      styles.btn,
                      styles.btnPrimary,
                      styles.btnFlex,
                      !token.trim() && styles.btnDisabled,
                    ]}
                    onPress={onConnect}
                    disabled={!token.trim()}
                  >
                    <Text style={styles.btnText}>Connect &amp; Start Mic</Text>
                  </Pressable>
                )}

                <Pressable
                  style={[
                    styles.btn,
                    styles.btnSecondary,
                    isMuted && styles.btnMuted,
                    status !== "connected" && styles.btnDisabled,
                  ]}
                  onPress={onToggleMute}
                  disabled={status !== "connected"}
                >
                  <Text style={styles.btnText}>
                    {isMuted ? "Unmute" : "Mute"}
                  </Text>
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.68)",
    justifyContent: "flex-end",
  },
  backdropDismiss: {
    flex: 1,
  },
  sheet: {
    backgroundColor: "rgba(18, 21, 28, 0.94)",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.18)",
    maxHeight: "88%",
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderHairline,
  },
  sheetTitle: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: "600",
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.09)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.18)",
    borderTopColor: "rgba(255, 255, 255, 0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  closeBtnText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: "600",
  },
  sheetScroll: {
    flexGrow: 0,
  },
  sheetContent: {
    padding: 14,
  },
  panelCard: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
    borderTopColor: COLORS.borderTopSheen,
    padding: 14,
    gap: 10,
  },
  panelHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 2,
  },
  panelTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: "600",
  },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
  },
  statusPillConnected: {
    borderColor: "rgba(52, 211, 153, 0.45)",
    backgroundColor: "rgba(52, 211, 153, 0.14)",
  },
  statusPillError: {
    borderColor: "rgba(248, 113, 113, 0.45)",
    backgroundColor: "rgba(248, 113, 113, 0.14)",
  },
  statusPillText: {
    color: COLORS.textMuted,
    fontSize: 10.5,
    fontWeight: "700",
  },
  label: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    fontWeight: "500",
    marginBottom: 5,
  },
  inputWithAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  inputFlex: {
    flex: 1,
  },
  input: {
    backgroundColor: COLORS.bgElevated,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
    color: COLORS.textPrimary,
    fontSize: 13,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  eyeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
  },
  eyeBtnText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: "600",
  },
  jwtBadge: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
  },
  jwtBadgeOk: {
    backgroundColor: "rgba(52, 211, 153, 0.12)",
    borderColor: "rgba(52, 211, 153, 0.35)",
  },
  jwtBadgeWarn: {
    backgroundColor: "rgba(251, 191, 36, 0.12)",
    borderColor: "rgba(251, 191, 36, 0.35)",
  },
  jwtBadgeText: {
    fontSize: 11.5,
    fontWeight: "500",
  },
  jwtTextOk: {
    color: COLORS.accentEmerald,
  },
  jwtTextWarn: {
    color: COLORS.accentAmber,
  },
  fieldRow: {
    flexDirection: "row",
    gap: 10,
  },
  fieldHalf: {
    flex: 1,
  },
  selectBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.bgElevated,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
    paddingHorizontal: 11,
    paddingVertical: 10,
    gap: 6,
  },
  disabledBox: {
    opacity: 0.6,
  },
  selectText: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 12.5,
  },
  selectArrow: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  dropdownMenu: {
    backgroundColor: COLORS.phoneBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
    overflow: "hidden",
  },
  dropdownItem: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderHairline,
  },
  dropdownItemActive: {
    backgroundColor: "rgba(138, 180, 248, 0.14)",
  },
  dropdownItemText: {
    color: COLORS.textPrimary,
    fontSize: 12.5,
  },
  errorBanner: {
    backgroundColor: "rgba(248, 113, 113, 0.14)",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(248, 113, 113, 0.38)",
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  errorText: {
    color: COLORS.accentRose,
    fontSize: 12,
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  btn: {
    borderRadius: 999,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
  },
  btnFlex: {
    flex: 1,
  },
  btnPrimary: {
    backgroundColor: "rgba(79, 70, 229, 0.85)",
    borderColor: "rgba(138, 180, 248, 0.5)",
    borderTopColor: "rgba(255, 255, 255, 0.35)",
  },
  btnDanger: {
    backgroundColor: "rgba(190, 18, 60, 0.85)",
    borderColor: "rgba(248, 113, 113, 0.5)",
  },
  btnSecondary: {
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.18)",
  },
  btnMuted: {
    borderColor: "rgba(251, 191, 36, 0.5)",
    backgroundColor: "rgba(251, 191, 36, 0.14)",
  },
  btnDisabled: {
    opacity: 0.45,
  },
  btnText: {
    color: COLORS.textPrimary,
    fontSize: 13.5,
    fontWeight: "600",
  },
});
