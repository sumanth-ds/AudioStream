import { useEffect, useState } from "react";
import {
  Battery,
  Mic,
  MicOff,
  Plug,
  PlugZap,
  Settings2,
  Signal,
  Wifi,
  X,
} from "lucide-react";
import { AudioVisualizer } from "./components/AudioVisualizer";
import { ConnectionPanel } from "./components/ConnectionPanel";
import { EventLogDrawer } from "./components/EventLogDrawer";
import { TranscriptFeed } from "./components/TranscriptFeed";
import { useRealtimeAudio } from "./hooks/useRealtimeAudio";
import { SessionMode } from "./types/realtime";

const DEFAULT_WS_URL = `${
  window.location.protocol === "https:" ? "wss:" : "ws:"
}//${window.location.host}/ws/realtime`;

export function App() {
  const [token, setToken] = useState("");
  const [model, setModel] = useState("gpt-realtime-2.1");
  const [mode, setMode] = useState<SessionMode>("translate");
  const [transcriptionModel, setTranscriptionModel] = useState("gpt-4o-transcribe");
  const [inputLanguage, setInputLanguage] = useState("auto");
  const [targetLanguage, setTargetLanguage] = useState("English");
  const [showSettings, setShowSettings] = useState(false);
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setClock(
        new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      );
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  const {
    status,
    errorMessage,
    isMuted,
    isSpeechDetected,
    micLevel,
    transcripts,
    events,
    connect,
    disconnect,
    toggleMute,
    clearTranscripts,
    clearEvents,
  } = useRealtimeAudio();

  useEffect(() => {
    if (status === "connected") {
      setShowSettings(false);
    }
  }, [status]);

  const handleConnect = () => {
    if (!token.trim()) {
      setShowSettings(true);
      return;
    }
    void connect({
      token,
      model: model.trim() || "gpt-realtime-2.1",
      mode,
      transcriptionModel,
      inputLanguage,
      targetLanguage: targetLanguage.trim() || "English",
      backendWsUrl: DEFAULT_WS_URL,
    });
  };

  return (
    <div className="phone-stage">
      <div className="android-phone">
        {/* Android Status Bar */}
        <div className="android-statusbar">
          <span className="status-clock">{clock}</span>
          <div className="punch-hole" aria-hidden="true" />
          <div className="status-icons">
            <Signal size={13} />
            <Wifi size={13} />
            <Battery size={14} />
          </div>
        </div>

        {/* Main Phone Content */}
        <main className="android-scroll">
          <AudioVisualizer
            status={status}
            micLevel={micLevel}
            isMuted={isMuted}
            isSpeechDetected={isSpeechDetected}
          />

          {errorMessage && !showSettings && (
            <div className="error-banner">{errorMessage}</div>
          )}

          <TranscriptFeed
            items={transcripts}
            languageHint={mode === "transcription" ? inputLanguage : undefined}
            onClear={clearTranscripts}
          />
          {import.meta.env.DEV && (
            <EventLogDrawer events={events} onClear={clearEvents} />
          )}
        </main>

        {/* Bottom Android Action Dock */}
        <div className="android-dock">
          {status === "connected" || status === "connecting" ? (
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => void disconnect()}
            >
              <Plug size={16} />
              <span>{status === "connecting" ? "Cancel" : "Disconnect"}</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleConnect}
            >
              <PlugZap size={16} />
              <span>
                {token.trim() ? "Connect & Start Mic" : "Configure JWT"}
              </span>
            </button>
          )}

          <button
            type="button"
            className={`btn btn-secondary ${isMuted ? "btn-muted" : ""}`}
            onClick={toggleMute}
            disabled={status !== "connected"}
            title={isMuted ? "Unmute microphone" : "Mute microphone"}
          >
            {isMuted ? <MicOff size={16} /> : <Mic size={16} />}
            <span>{isMuted ? "Unmute" : "Mute"}</span>
          </button>

          {token.trim() && (
            <button
              type="button"
              className={`appbar-icon-btn ${showSettings ? "active" : ""}`}
              onClick={() => setShowSettings((v) => !v)}
              title="Settings (Connection & Auth)"
            >
              <Settings2 size={18} />
            </button>
          )}
        </div>

        {/* Android Gesture Navigation Pill */}
        <div className="android-navbar">
          <div className="gesture-pill" />
        </div>

        {/* Settings Sheet (Connection & Auth) */}
        {showSettings && (
          <div
            className="settings-backdrop"
            onClick={() => setShowSettings(false)}
          >
            <div
              className="settings-sheet"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="settings-sheet-header">
                <span>Settings</span>
                <button
                  type="button"
                  className="appbar-icon-btn"
                  onClick={() => setShowSettings(false)}
                  title="Close Settings"
                >
                  <X size={16} />
                </button>
              </div>
              <ConnectionPanel
                token={token}
                onTokenChange={setToken}
                model={model}
                onModelChange={setModel}
                mode={mode}
                onModeChange={setMode}
                transcriptionModel={transcriptionModel}
                onTranscriptionModelChange={setTranscriptionModel}
                inputLanguage={inputLanguage}
                onInputLanguageChange={setInputLanguage}
                targetLanguage={targetLanguage}
                onTargetLanguageChange={setTargetLanguage}
                status={status}
                isMuted={isMuted}
                onConnect={handleConnect}
                onDisconnect={() => void disconnect()}
                onToggleMute={toggleMute}
                errorMessage={errorMessage}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
