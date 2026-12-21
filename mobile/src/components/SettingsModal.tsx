import React, { useEffect, useMemo, useState } from "react";
import {
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ConnectionStatus,
  OfflineModelInfo,
  SessionMode,
  SttEngine,
} from "../native/AudioStreamBridge";
import { COLORS } from "../theme";
import { inspectJwt } from "../utils/jwt";
import { ApkDownloadManager } from "../updates/ApkDownloadManager";
import {
  fetchLatestRelease,
  getCurrentAppVersion,
  UpdateCheckError,
} from "../updates/ReleaseUpdateService";
import { formatBytes, formatSpeed, isNewerVersion } from "../updates/releaseUtils";
import type { ApkDownloadJob, LatestRelease } from "../updates/types";

interface SettingsModalProps {
  visible: boolean;
  onClose: () => void;
  sttEngine: SttEngine;
  onSttEngineChange: (value: SttEngine) => void;
  offlineModelId: string;
  onOfflineModelIdChange: (value: string) => void;
  offlineThreads: number;
  onOfflineThreadsChange: (value: number) => void;
  offlineVadSilenceMs: number;
  onOfflineVadSilenceMsChange: (value: number) => void;
  offlineModels: OfflineModelInfo[];
  downloadingModelId: string | null;
  downloadProgress: number;
  downloadStatusText: string;
  onDownloadModel: (modelId: string) => void;
  onDeleteModel: (modelId: string) => void;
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

const THREAD_OPTIONS = [2, 4, 6];
const VAD_SILENCE_OPTIONS = [250, 350, 500];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  visible,
  onClose,
  sttEngine,
  onSttEngineChange,
  offlineModelId,
  onOfflineModelIdChange,
  offlineThreads,
  onOfflineThreadsChange,
  offlineVadSilenceMs,
  onOfflineVadSilenceMsChange,
  offlineModels,
  downloadingModelId,
  downloadProgress,
  downloadStatusText,
  onDownloadModel,
  onDeleteModel,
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
  const { height: windowHeight } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [showToken, setShowToken] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<
    "mode" | "stt" | "lang" | "offlineModel" | null
  >(null);

  useEffect(() => {
    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates?.height ?? 0);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const jwtInfo = useMemo(() => inspectJwt(token), [token]);
  const isBusy = status === "connecting" || status === "connected";

  const [currentVersion, setCurrentVersion] = useState("1.0");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [latestRelease, setLatestRelease] = useState<LatestRelease | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateChecked, setUpdateChecked] = useState(false);
  const [downloadJob, setDownloadJob] = useState<ApkDownloadJob | null>(
    () => ApkDownloadManager.getJob()
  );

  useEffect(() => {
    void getCurrentAppVersion().then(setCurrentVersion);
    void ApkDownloadManager.hydrate();
    return ApkDownloadManager.subscribe(setDownloadJob);
  }, []);

  const hasNewerUpdate = Boolean(
    latestRelease && isNewerVersion(latestRelease.version, currentVersion)
  );

  const handleCheckUpdates = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    setUpdateError(null);
    try {
      const release = await fetchLatestRelease(true);
      setLatestRelease(release);
      setUpdateChecked(true);
    } catch (err) {
      setUpdateError(
        err instanceof UpdateCheckError
          ? err.message
          : "Could not check for updates."
      );
      setUpdateChecked(true);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleStartApkUpdate = async () => {
    if (!latestRelease) return;
    setUpdateError(null);
    try {
      await ApkDownloadManager.start({
        version: latestRelease.version,
        apkName: latestRelease.apkName,
        downloadUrl: latestRelease.downloadUrl,
        sizeBytes: latestRelease.sizeBytes,
      });
    } catch (err) {
      setUpdateError(
        err instanceof Error ? err.message : "Failed to start APK download."
      );
    }
  };

  const selectedModeLabel =
    SESSION_MODES.find((m) => m.value === mode)?.label ?? mode;
  const selectedSttLabel =
    TRANSCRIPTION_MODELS.find((m) => m.value === transcriptionModel)?.label ??
    transcriptionModel;
  const selectedLangLabel =
    SPOKEN_LANGUAGES.find((l) => l.value === inputLanguage)?.label ??
    inputLanguage;
  const selectedOfflineModel = useMemo(
    () => offlineModels.find((m) => m.id === offlineModelId),
    [offlineModels, offlineModelId]
  );

  const canStartOffline =
    sttEngine === "offline" &&
    Boolean(selectedOfflineModel?.isDownloaded) &&
    downloadingModelId === null;
  const canStartOnline = sttEngine === "online" && token.trim().length > 0;
  const canConnect = sttEngine === "offline" ? canStartOffline : canStartOnline;

  const availableSheetHeight =
    keyboardHeight > 0
      ? Math.max(260, windowHeight - keyboardHeight - insets.top - 12)
      : windowHeight * 0.88;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent={false}
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.backdrop,
          keyboardHeight > 0 && { paddingBottom: keyboardHeight },
        ]}
      >
        <Pressable style={styles.backdropDismiss} onPress={onClose} />
        <View
          style={[
            styles.sheetCard,
            {
              maxHeight: availableSheetHeight,
              paddingBottom:
                keyboardHeight > 0 ? 12 : Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Settings</Text>
            <View style={styles.headerRight}>
              <View
                style={[
                  styles.statusPill,
                  status === "connected" && styles.statusPillConnected,
                  status === "error" && styles.statusPillError,
                ]}
              >
                <Text style={styles.statusPillText}>{status.toUpperCase()}</Text>
              </View>
              <Pressable style={styles.closeBtn} onPress={onClose}>
                <Text style={styles.closeBtnText}>✕</Text>
              </Pressable>
            </View>
          </View>

          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetContent}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            showsVerticalScrollIndicator={false}
          >
            {/* Card 1: STT Engine Selector */}
            <View style={styles.cardView}>
              <Text style={styles.cardTitle}>Speech-to-Text Engine</Text>
              <View style={styles.segmentedRow}>
                <Pressable
                  style={[
                    styles.segmentBtn,
                    sttEngine === "online" && styles.segmentBtnActive,
                    isBusy && styles.disabledBox,
                  ]}
                  disabled={isBusy}
                  onPress={() => {
                    setOpenDropdown(null);
                    onSttEngineChange("online");
                  }}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      sttEngine === "online" && styles.segmentTextActive,
                    ]}
                  >
                    Online (OpenAI)
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.segmentBtn,
                    sttEngine === "offline" && styles.segmentBtnActive,
                    isBusy && styles.disabledBox,
                  ]}
                  disabled={isBusy}
                  onPress={() => {
                    setOpenDropdown(null);
                    onSttEngineChange("offline");
                  }}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      sttEngine === "offline" && styles.segmentTextActive,
                    ]}
                  >
                    Offline (Sherpa-ONNX)
                  </Text>
                </Pressable>
              </View>
              <Text style={styles.helperText}>
                {sttEngine === "offline"
                  ? "Runs IndicConformer / NeMo INT8 100% locally on your phone at 16 kHz."
                  : "Streams 24 kHz audio to OpenAI Realtime API."}
              </Text>
            </View>

            {/* Card 2: Offline Model & Fast STT Config */}
            {sttEngine === "offline" ? (
              <View style={styles.cardView}>
                <View style={styles.cardHeaderRow}>
                  <Text style={styles.cardTitle}>Offline Model &amp; Speed</Text>
                  <View
                    style={[
                      styles.badgePill,
                      selectedOfflineModel?.isDownloaded
                        ? styles.badgePillOk
                        : styles.badgePillWarn,
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgePillText,
                        selectedOfflineModel?.isDownloaded
                          ? styles.jwtTextOk
                          : styles.jwtTextWarn,
                      ]}
                    >
                      {selectedOfflineModel?.isDownloaded
                        ? `Ready · ${selectedOfflineModel.downloadedSizeMb.toFixed(0)} MB`
                        : `Not Downloaded · ~${selectedOfflineModel?.approxSizeMb ?? 190} MB`}
                    </Text>
                  </View>
                </View>

                <Text style={styles.label}>Language Model (HuggingFace)</Text>
                <Pressable
                  style={[styles.selectBox, isBusy && styles.disabledBox]}
                  onPress={() =>
                    !isBusy &&
                    setOpenDropdown((v) =>
                      v === "offlineModel" ? null : "offlineModel"
                    )
                  }
                >
                  <Text style={styles.selectText} numberOfLines={1}>
                    {selectedOfflineModel?.name ?? offlineModelId}
                  </Text>
                  <Text style={styles.selectArrow}>▾</Text>
                </Pressable>

                {openDropdown === "offlineModel" && (
                  <View style={styles.dropdownMenu}>
                    <ScrollView
                      style={styles.dropdownScroll}
                      nestedScrollEnabled
                      keyboardShouldPersistTaps="handled"
                    >
                      {offlineModels.map((opt) => (
                        <Pressable
                          key={opt.id}
                          style={[
                            styles.dropdownItem,
                            offlineModelId === opt.id &&
                              styles.dropdownItemActive,
                          ]}
                          onPress={() => {
                            onOfflineModelIdChange(opt.id);
                            setOpenDropdown(null);
                          }}
                        >
                          <View style={styles.dropdownRow}>
                            <Text style={styles.dropdownItemText}>
                              {opt.name}
                            </Text>
                            <Text style={styles.dropdownMeta}>
                              {opt.isDownloaded
                                ? "Ready"
                                : `~${opt.approxSizeMb} MB`}
                            </Text>
                          </View>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                )}

                {downloadingModelId === offlineModelId ? (
                  <View style={styles.progressBox}>
                    <View style={styles.progressHeader}>
                      <Text style={styles.progressText}>
                        {downloadStatusText || "Downloading..."}
                      </Text>
                      <Text style={styles.progressText}>{downloadProgress}%</Text>
                    </View>
                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressFill,
                          { width: `${downloadProgress}%` },
                        ]}
                      />
                    </View>
                  </View>
                ) : (
                  <View style={styles.modelActionsRow}>
                    {!selectedOfflineModel?.isDownloaded ? (
                      <Pressable
                        style={[
                          styles.btn,
                          styles.btnPrimary,
                          styles.btnFlex,
                          (isBusy || downloadingModelId !== null) &&
                            styles.btnDisabled,
                        ]}
                        disabled={isBusy || downloadingModelId !== null}
                        onPress={() => onDownloadModel(offlineModelId)}
                      >
                        <Text style={styles.btnText}>
                          Download Model (~
                          {selectedOfflineModel?.approxSizeMb ?? 190} MB)
                        </Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        style={[
                          styles.btn,
                          styles.btnSecondary,
                          styles.btnFlex,
                          isBusy && styles.btnDisabled,
                        ]}
                        disabled={isBusy}
                        onPress={() => onDeleteModel(offlineModelId)}
                      >
                        <Text style={styles.btnText}>Delete Local Model</Text>
                      </Pressable>
                    )}
                  </View>
                )}

                <View style={styles.fieldRow}>
                  <View style={styles.fieldHalf}>
                    <Text style={styles.label}>CPU Threads</Text>
                    <View style={styles.chipRow}>
                      {THREAD_OPTIONS.map((t) => (
                        <Pressable
                          key={t}
                          style={[
                            styles.chip,
                            offlineThreads === t && styles.chipActive,
                            isBusy && styles.disabledBox,
                          ]}
                          disabled={isBusy}
                          onPress={() => onOfflineThreadsChange(t)}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              offlineThreads === t && styles.chipTextActive,
                            ]}
                          >
                            {t}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>

                  <View style={styles.fieldHalf}>
                    <Text style={styles.label}>VAD Silence (ms)</Text>
                    <View style={styles.chipRow}>
                      {VAD_SILENCE_OPTIONS.map((ms) => (
                        <Pressable
                          key={ms}
                          style={[
                            styles.chip,
                            offlineVadSilenceMs === ms && styles.chipActive,
                            isBusy && styles.disabledBox,
                          ]}
                          disabled={isBusy}
                          onPress={() => onOfflineVadSilenceMsChange(ms)}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              offlineVadSilenceMs === ms &&
                                styles.chipTextActive,
                            ]}
                          >
                            {ms}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                </View>

                <Text style={styles.helperText}>
                  All models download directly to your phone and run 100% offline — no server needed.
                </Text>
              </View>
            ) : (
              /* Card 2 (Online): Connection & Auth */
              <View style={styles.cardView}>
                <Text style={styles.cardTitle}>Connection &amp; Auth</Text>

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
              </View>
            )}

            {/* Card 3: Actions */}
            <View style={styles.cardView}>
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
                      !canConnect && styles.btnDisabled,
                    ]}
                    onPress={onConnect}
                    disabled={!canConnect}
                  >
                    <Text style={styles.btnText}>
                      {sttEngine === "offline"
                        ? "Start Offline Mic"
                        : "Connect & Start Mic"}
                    </Text>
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

            {/* Card 5: App Updates (GitHub Releases) */}
            <View style={styles.cardView}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>App Updates</Text>
                <View style={[styles.badgePill, styles.badgePillOk]}>
                  <Text style={[styles.badgePillText, styles.jwtTextOk]}>
                    v{currentVersion}
                  </Text>
                </View>
              </View>

              {downloadJob &&
              (downloadJob.status === "downloading" ||
                downloadJob.status === "pending" ||
                downloadJob.status === "paused") ? (
                <View style={styles.progressBox}>
                  <View style={styles.progressHeader}>
                    <Text style={styles.progressText}>
                      Downloading v{downloadJob.version}{" "}
                      {downloadJob.speedBytesPerSecond > 0
                        ? `· ${formatSpeed(downloadJob.speedBytesPerSecond)}`
                        : ""}
                    </Text>
                    <Text style={styles.progressText}>
                      {downloadJob.totalBytes > 0
                        ? `${Math.min(
                            100,
                            Math.round(
                              (downloadJob.bytesDownloaded / downloadJob.totalBytes) *
                                100
                            )
                          )}%`
                        : formatBytes(downloadJob.bytesDownloaded)}
                    </Text>
                  </View>
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width: `${
                            downloadJob.totalBytes > 0
                              ? Math.min(
                                  100,
                                  Math.round(
                                    (downloadJob.bytesDownloaded /
                                      downloadJob.totalBytes) *
                                      100
                                  )
                                )
                              : 15
                          }%`,
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.actionRow}>
                    <Pressable
                      style={[styles.btn, styles.btnDanger]}
                      onPress={() => void ApkDownloadManager.cancel()}
                    >
                      <Text style={styles.btnText}>Cancel Download</Text>
                    </Pressable>
                  </View>
                </View>
              ) : downloadJob?.status === "completed" ? (
                <View style={styles.actionRow}>
                  <Pressable
                    style={[styles.btn, styles.btnPrimary]}
                    onPress={() => void ApkDownloadManager.install()}
                  >
                    <Text style={styles.btnText}>
                      {downloadJob.needsInstallPermission
                        ? "Allow Install Permission"
                        : `Install v${downloadJob.version}`}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.btn, styles.btnSecondary]}
                    onPress={() => void ApkDownloadManager.cancel()}
                  >
                    <Text style={styles.btnText}>Dismiss</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  {hasNewerUpdate && latestRelease ? (
                    <Text style={styles.helperText}>
                      Update available: v{latestRelease.version} (
                      {formatBytes(latestRelease.sizeBytes)})
                    </Text>
                  ) : updateChecked && !updateError ? (
                    <Text style={styles.helperText}>
                      You are on the latest available version.
                    </Text>
                  ) : (
                    <Text style={styles.helperText}>
                      Downloads signed release APKs directly from GitHub Releases.
                    </Text>
                  )}

                  {(updateError || downloadJob?.error) && (
                    <View style={styles.errorBanner}>
                      <Text style={styles.errorText}>
                        {updateError ?? downloadJob?.error}
                      </Text>
                    </View>
                  )}

                  <View style={styles.actionRow}>
                    <Pressable
                      style={[
                        styles.btn,
                        styles.btnSecondary,
                        checkingUpdate && styles.btnDisabled,
                      ]}
                      onPress={() => void handleCheckUpdates()}
                      disabled={checkingUpdate}
                    >
                      <Text style={styles.btnText}>
                        {checkingUpdate ? "Checking..." : "Check for Updates"}
                      </Text>
                    </Pressable>
                    {hasNewerUpdate && latestRelease && (
                      <Pressable
                        style={[styles.btn, styles.btnPrimary]}
                        onPress={() => void handleStartApkUpdate()}
                      >
                        <Text style={styles.btnText}>Download &amp; Install</Text>
                      </Pressable>
                    )}
                  </View>
                </>
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.72)",
    justifyContent: "flex-end",
  },
  backdropDismiss: {
    flex: 1,
  },
  sheetCard: {
    backgroundColor: "rgba(18, 21, 28, 0.97)",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.18)",
    elevation: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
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
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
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
    gap: 12,
  },
  cardView: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
    borderTopColor: COLORS.borderTopSheen,
    padding: 14,
    gap: 10,
    elevation: 6,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cardTitle: {
    color: COLORS.textPrimary,
    fontSize: 14.5,
    fontWeight: "600",
  },
  segmentedRow: {
    flexDirection: "row",
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
    alignItems: "center",
  },
  segmentBtnActive: {
    backgroundColor: "rgba(79, 70, 229, 0.32)",
    borderColor: "rgba(138, 180, 248, 0.6)",
  },
  segmentText: {
    color: COLORS.textMuted,
    fontSize: 12.5,
    fontWeight: "600",
  },
  segmentTextActive: {
    color: COLORS.textPrimary,
  },
  helperText: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    lineHeight: 16,
  },
  badgePill: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderWidth: 1,
  },
  badgePillOk: {
    backgroundColor: "rgba(52, 211, 153, 0.12)",
    borderColor: "rgba(52, 211, 153, 0.35)",
  },
  badgePillWarn: {
    backgroundColor: "rgba(251, 191, 36, 0.12)",
    borderColor: "rgba(251, 191, 36, 0.35)",
  },
  badgePillText: {
    fontSize: 10.5,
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
    marginBottom: 4,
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
  dropdownScroll: {
    maxHeight: 200,
  },
  dropdownRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  dropdownMeta: {
    color: COLORS.textMuted,
    fontSize: 11,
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
  progressBox: {
    gap: 6,
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  progressText: {
    color: COLORS.textMuted,
    fontSize: 11.5,
  },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: COLORS.bgElevated,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: "rgba(138, 180, 248, 0.85)",
  },
  modelActionsRow: {
    flexDirection: "row",
  },
  chipRow: {
    flexDirection: "row",
    gap: 6,
  },
  chip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderHairline,
    alignItems: "center",
  },
  chipActive: {
    backgroundColor: "rgba(79, 70, 229, 0.32)",
    borderColor: "rgba(138, 180, 248, 0.6)",
  },
  chipText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: "600",
  },
  chipTextActive: {
    color: COLORS.textPrimary,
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
