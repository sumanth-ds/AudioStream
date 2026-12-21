import React, { useCallback, useEffect, useState } from "react";
import {
  AppState,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { AudioVisualizer } from "./src/components/AudioVisualizer";
import { EventLogDrawer } from "./src/components/EventLogDrawer";
import { PermissionGate } from "./src/components/PermissionGate";
import { SettingsModal } from "./src/components/SettingsModal";
import { TranscriptFeed } from "./src/components/TranscriptFeed";
import {
  AudioStreamBridge,
  audioStreamEvents,
  ConnectionStatus,
  OfflineModelInfo,
  PermissionStatus,
  RawEventLog,
  SessionMode,
  SttEngine,
  TranscriptItem,
} from "./src/native/AudioStreamBridge";
import { COLORS } from "./src/theme";

function AudioStreamApp() {
  const insets = useSafeAreaInsets();

  const [token, setToken] = useState("");
  const [model, setModel] = useState("gpt-realtime-2.1");
  const [mode, setMode] = useState<SessionMode>("translate");
  const [transcriptionModel, setTranscriptionModel] =
    useState("gpt-4o-transcribe");
  const [inputLanguage, setInputLanguage] = useState("auto");
  const [targetLanguage, setTargetLanguage] = useState("English");
  const [sttEngine, setSttEngine] = useState<SttEngine>("online");
  const [offlineModelId, setOfflineModelId] = useState("en");
  const [offlineThreads, setOfflineThreads] = useState(4);
  const [offlineVadSilenceMs, setOfflineVadSilenceMs] = useState(300);
  const [offlineModels, setOfflineModels] = useState<OfflineModelInfo[]>([]);
  const [downloadingModelId, setDownloadingModelId] = useState<string | null>(
    null
  );
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadStatusText, setDownloadStatusText] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [activeLangCode, setActiveLangCode] = useState("EN");

  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeechDetected, setIsSpeechDetected] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [transcripts, setTranscripts] = useState<TranscriptItem[]>([]);
  const [events, setEvents] = useState<RawEventLog[]>([]);
  const [permissionsLoaded, setPermissionsLoaded] = useState(false);
  const [permissions, setPermissions] = useState<PermissionStatus>({
    microphone: false,
    notifications: false,
    overlay: false,
    accessibility: false,
  });

  const refreshPermissions = useCallback(async () => {
    const next = await AudioStreamBridge.getPermissionStatus();
    setPermissions(next);
    setPermissionsLoaded(true);
  }, []);

  const refreshOfflineModels = useCallback(async () => {
    const models = await AudioStreamBridge.getOfflineModels();
    setOfflineModels(models);
  }, []);

  useEffect(() => {
    void AudioStreamBridge.loadConfig().then((cfg) => {
      setToken(cfg.token);
      setModel(cfg.model);
      setMode(cfg.mode);
      setTranscriptionModel(cfg.transcriptionModel);
      setInputLanguage(cfg.inputLanguage);
      setTargetLanguage(cfg.targetLanguage);
      setSttEngine(cfg.sttEngine ?? "online");
      setOfflineModelId(cfg.offlineModelId ?? "en");
      setOfflineThreads(cfg.offlineThreads ?? 4);
      setOfflineVadSilenceMs(cfg.offlineVadSilenceMs ?? 450);
    });
    void refreshPermissions();
    void refreshOfflineModels();

    const subApp = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refreshPermissions();
      }
    });

    const subStatus = audioStreamEvents?.addListener(
      "AudioStreamStatus",
      (rawEv: unknown) => {
        const ev = rawEv as { status: ConnectionStatus; error?: string };
        setStatus(ev.status);
        setErrorMessage(ev.error ?? null);
        if (ev.status === "connected") {
          setShowSettings(false);
        }
        if (ev.status === "disconnected" || ev.status === "error") {
          setIsMuted(false);
          setIsSpeechDetected(false);
          setMicLevel(0);
        }
      }
    );

    const subMic = audioStreamEvents?.addListener(
      "AudioStreamMicLevel",
      (rawEv: unknown) => {
        const ev = rawEv as { level: number };
        setMicLevel(ev.level);
      }
    );

    const subSpeech = audioStreamEvents?.addListener(
      "AudioStreamSpeech",
      (rawEv: unknown) => {
        const ev = rawEv as { detected: boolean };
        setIsSpeechDetected(ev.detected);
      }
    );

    const subTranscript = audioStreamEvents?.addListener(
      "AudioStreamTranscript",
      (rawEv: unknown) => {
        const ev = rawEv as {
          text: string;
          role: "user" | "assistant";
          isFinal: boolean;
          replace?: boolean;
        };
        setTranscripts((prev) => {
          const last = prev[prev.length - 1];
          if (!ev.isFinal) {
            if (last && last.role === ev.role && !last.isFinal) {
              return [
                ...prev.slice(0, -1),
                { ...last, text: ev.replace ? ev.text : last.text + ev.text },
              ];
            }
            return [
              ...prev,
              {
                id: `${Date.now()}-${Math.random()}`,
                role: ev.role,
                text: ev.text,
                isFinal: false,
              },
            ];
          }

          if (last && last.role === ev.role && !last.isFinal) {
            return [
              ...prev.slice(0, -1),
              { ...last, text: ev.text, isFinal: true },
            ];
          }
          return [
            ...prev,
            {
              id: `${Date.now()}-${Math.random()}`,
              role: ev.role,
              text: ev.text,
              isFinal: true,
            },
          ];
        });
      }
    );

    const subWs = audioStreamEvents?.addListener(
      "AudioStreamWsEvent",
      (rawEv: unknown) => {
        const ev = rawEv as { direction: "in" | "out"; type: string };
        if (ev.type.startsWith("language.detected:")) {
          const code = ev.type.split(":")[1]?.trim().toUpperCase();
          if (code) setActiveLangCode(code);
        }
        const ts = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });
        setEvents((prev) => [
          ...prev.slice(-199),
          {
            id: `${Date.now()}-${Math.random()}`,
            direction: ev.direction,
            type: ev.type,
            timestamp: ts,
          },
        ]);
      }
    );

    const subModelProgress = audioStreamEvents?.addListener(
      "AudioStreamModelProgress",
      (rawEv: unknown) => {
        const ev = rawEv as {
          modelId: string;
          progress: number;
          status: string;
        };
        setDownloadingModelId(ev.modelId);
        setDownloadProgress(ev.progress);
        setDownloadStatusText(ev.status);
      }
    );

    return () => {
      subApp.remove();
      subStatus?.remove();
      subMic?.remove();
      subSpeech?.remove();
      subTranscript?.remove();
      subWs?.remove();
      subModelProgress?.remove();
    };
  }, [refreshPermissions, refreshOfflineModels]);

  const persistConfig = useCallback(
    (overrides?: Partial<{
      token: string;
      model: string;
      mode: SessionMode;
      transcriptionModel: string;
      inputLanguage: string;
      targetLanguage: string;
      sttEngine: SttEngine;
      offlineModelId: string;
      offlineThreads: number;
      offlineVadSilenceMs: number;
    }>) => {
      AudioStreamBridge.saveConfig({
        token: overrides?.token ?? token,
        model: (overrides?.model ?? model).trim() || "gpt-realtime-2.1",
        mode: overrides?.mode ?? mode,
        transcriptionModel: overrides?.transcriptionModel ?? transcriptionModel,
        inputLanguage: overrides?.inputLanguage ?? inputLanguage,
        targetLanguage:
          (overrides?.targetLanguage ?? targetLanguage).trim() || "English",
        sttEngine: overrides?.sttEngine ?? sttEngine,
        offlineModelId: overrides?.offlineModelId ?? offlineModelId,
        offlineThreads: overrides?.offlineThreads ?? offlineThreads,
        offlineVadSilenceMs:
          overrides?.offlineVadSilenceMs ?? offlineVadSilenceMs,
      });
    },
    [
      token,
      model,
      mode,
      transcriptionModel,
      inputLanguage,
      targetLanguage,
      sttEngine,
      offlineModelId,
      offlineThreads,
      offlineVadSilenceMs,
    ]
  );

  const handleDownloadModel = useCallback(
    async (modelId: string) => {
      setErrorMessage(null);
      setDownloadingModelId(modelId);
      setDownloadProgress(0);
      setDownloadStatusText("Starting download...");
      try {
        await AudioStreamBridge.downloadOfflineModel(modelId);
        await refreshOfflineModels();
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to download model";
        setErrorMessage(msg);
      } finally {
        setDownloadingModelId(null);
        setDownloadProgress(0);
        setDownloadStatusText("");
      }
    },
    [refreshOfflineModels]
  );

  const handleDeleteModel = useCallback(
    async (modelId: string) => {
      await AudioStreamBridge.deleteOfflineModel(modelId);
      await refreshOfflineModels();
    },
    [refreshOfflineModels]
  );

  const handleConnect = () => {
    if (sttEngine === "offline") {
      const selected = offlineModels.find((m) => m.id === offlineModelId);
      if (selected && !selected.isDownloaded) {
        setShowSettings(true);
        return;
      }
    } else if (!token.trim()) {
      setShowSettings(true);
      return;
    }
    setErrorMessage(null);
    persistConfig();
    AudioStreamBridge.startDictation();
  };

  const handleDisconnect = () => {
    AudioStreamBridge.stopDictation();
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    AudioStreamBridge.setMuted(next);
  };

  const allReady =
    permissions.microphone &&
    permissions.notifications &&
    permissions.overlay &&
    permissions.accessibility;

  if (!permissionsLoaded) {
    return <View style={styles.root} />;
  }

  if (!allReady) {
    return (
      <PermissionGate
        permissions={permissions}
        onRefresh={() => void refreshPermissions()}
      />
    );
  }

  return (
    <View style={styles.root}>
      {/* Ambient Glassmorphism Background Glows */}
      <View pointerEvents="none" style={styles.glowTop} />
      <View pointerEvents="none" style={styles.glowBottom} />

      {/* Main Scrollable Content */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top, 12) + 4,
            paddingBottom: Math.max(insets.bottom, 12) + 96,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <AudioVisualizer
          status={status}
          micLevel={micLevel}
          isMuted={isMuted}
          isSpeechDetected={isSpeechDetected}
        />

        {errorMessage && !showSettings && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        )}

        <TranscriptFeed
          items={transcripts}
          onClear={() => setTranscripts([])}
        />

        {__DEV__ && (
          <EventLogDrawer events={events} onClear={() => setEvents([])} />
        )}
      </ScrollView>

      {/* Floating Transparent Glass Action Dock */}
      <View
        style={[
          styles.dock,
          { bottom: Math.max(insets.bottom, 10) + 8 },
        ]}
      >
        {status === "connected" || status === "connecting" ? (
          <Pressable
            style={[styles.btn, styles.btnDanger, styles.btnFlex]}
            onPress={handleDisconnect}
          >
            <Text style={styles.btnText}>
              {status === "connecting" ? "Cancel" : "Disconnect"}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            style={[styles.btn, styles.btnPrimary, styles.btnFlex]}
            onPress={handleConnect}
          >
            <Text style={styles.btnText}>
              {sttEngine === "offline"
                ? "Start Offline Mic"
                : token.trim()
                ? "Connect & Start Mic"
                : "Configure JWT"}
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
          onPress={handleToggleMute}
          disabled={status !== "connected"}
        >
          <Text style={styles.btnText}>{isMuted ? "Unmute" : "Mute"}</Text>
        </Pressable>

        {sttEngine === "offline" && status === "connected" && (
          <Pressable
            style={[styles.settingsBtn, styles.settingsBtnActive]}
            onPress={() => AudioStreamBridge.cycleOfflineLanguage()}
          >
            <Text style={styles.settingsBtnText}>{activeLangCode}</Text>
          </Pressable>
        )}

        <Pressable
          style={[
            styles.settingsBtn,
            showSettings && styles.settingsBtnActive,
          ]}
          onPress={() => setShowSettings((v) => !v)}
        >
          <Text style={styles.settingsBtnText}>⚙</Text>
        </Pressable>
      </View>

      {/* Settings Sheet */}
      <SettingsModal
        visible={showSettings}
        onClose={() => setShowSettings(false)}
        sttEngine={sttEngine}
        onSttEngineChange={(v) => {
          setSttEngine(v);
          persistConfig({ sttEngine: v });
        }}
        offlineModelId={offlineModelId}
        onOfflineModelIdChange={(v) => {
          setOfflineModelId(v);
          persistConfig({ offlineModelId: v });
        }}
        offlineThreads={offlineThreads}
        onOfflineThreadsChange={(v) => {
          setOfflineThreads(v);
          persistConfig({ offlineThreads: v });
        }}
        offlineVadSilenceMs={offlineVadSilenceMs}
        onOfflineVadSilenceMsChange={(v) => {
          setOfflineVadSilenceMs(v);
          persistConfig({ offlineVadSilenceMs: v });
        }}
        offlineModels={offlineModels}
        downloadingModelId={downloadingModelId}
        downloadProgress={downloadProgress}
        downloadStatusText={downloadStatusText}
        onDownloadModel={(id) => void handleDownloadModel(id)}
        onDeleteModel={(id) => void handleDeleteModel(id)}
        token={token}
        onTokenChange={(v) => {
          setToken(v);
          persistConfig({ token: v });
        }}
        model={model}
        onModelChange={(v) => {
          setModel(v);
          persistConfig({ model: v });
        }}
        mode={mode}
        onModeChange={(v) => {
          setMode(v);
          persistConfig({ mode: v });
        }}
        transcriptionModel={transcriptionModel}
        onTranscriptionModelChange={(v) => {
          setTranscriptionModel(v);
          persistConfig({ transcriptionModel: v });
        }}
        inputLanguage={inputLanguage}
        onInputLanguageChange={(v) => {
          setInputLanguage(v);
          persistConfig({ inputLanguage: v });
        }}
        targetLanguage={targetLanguage}
        onTargetLanguageChange={(v) => {
          setTargetLanguage(v);
          persistConfig({ targetLanguage: v });
        }}
        status={status}
        isMuted={isMuted}
        onConnect={handleConnect}
        onDisconnect={handleDisconnect}
        onToggleMute={handleToggleMute}
        errorMessage={errorMessage}
      />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <AudioStreamApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.phoneBg,
  },
  glowTop: {
    position: "absolute",
    top: -60,
    alignSelf: "center",
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: "rgba(79, 70, 229, 0.16)",
  },
  glowBottom: {
    position: "absolute",
    bottom: 40,
    right: -80,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: "rgba(34, 211, 238, 0.09)",
  },
  appBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderHairline,
    backgroundColor: "rgba(15, 17, 21, 0.72)",
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
    marginRight: 10,
  },
  brandMark: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: COLORS.accentIndigoDeep,
    alignItems: "center",
    justifyContent: "center",
  },
  brandMarkText: {
    color: "#ffffff",
    fontSize: 12.5,
    fontWeight: "700",
  },
  brandTextWrap: {
    flex: 1,
  },
  brandTitle: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: "600",
  },
  brandSubtitle: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    marginTop: 1,
  },
  settingsBtn: {
    width: 38,
    height: 38,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.09)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.18)",
    borderTopColor: "rgba(255, 255, 255, 0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  settingsBtnActive: {
    borderColor: COLORS.borderFocus,
    backgroundColor: "rgba(138, 180, 248, 0.16)",
  },
  settingsBtnText: {
    color: COLORS.textPrimary,
    fontSize: 17,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 14,
    gap: 12,
  },
  errorBanner: {
    backgroundColor: "rgba(248, 113, 113, 0.14)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(248, 113, 113, 0.38)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    color: COLORS.accentRose,
    fontSize: 12.5,
  },
  dock: {
    position: "absolute",
    left: 14,
    right: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.22)",
    borderTopColor: "rgba(255, 255, 255, 0.34)",
    backgroundColor: "rgba(24, 27, 34, 0.76)",
    elevation: 12,
  },
  btn: {
    borderRadius: 999,
    paddingVertical: 12,
    paddingHorizontal: 18,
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
    backgroundColor: "rgba(255, 255, 255, 0.08)",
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
