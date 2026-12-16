import React, { useMemo, useState } from "react";
import {
  Eye,
  EyeOff,
  KeyRound,
  Mic,
  MicOff,
  Plug,
  PlugZap,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { ConnectionStatus, SessionMode } from "../types/realtime";
import { inspectJwt } from "../utils/jwt";

interface ConnectionPanelProps {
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

export const ConnectionPanel: React.FC<ConnectionPanelProps> = ({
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
  const [showToken, setShowToken] = useState(false);
  const jwtInfo = useMemo(() => inspectJwt(token), [token]);
  const isBusy = status === "connecting" || status === "connected";

  return (
    <section className="panel-card">
      <div className="panel-header">
        <div className="panel-title-group">
          <KeyRound size={16} className="accent-icon" />
          <h2>Connection &amp; Auth</h2>
        </div>
        <span className={`status-pill status-pill-${status}`}>
          {status.toUpperCase()}
        </span>
      </div>

      <div className="field-group">
        <label htmlFor="jwt-input">Bearer JWT Token</label>
        <div className="input-with-action">
          <input
            id="jwt-input"
            type={showToken ? "text" : "password"}
            value={token}
            onChange={(e) => onTokenChange(e.target.value)}
            placeholder="Paste eyJhbGci... or Bearer eyJhbGci..."
            disabled={isBusy}
            spellCheck={false}
            autoComplete="off"
          />
          <button
            type="button"
            className="icon-btn"
            onClick={() => setShowToken((v) => !v)}
            title={showToken ? "Hide token" : "Reveal token"}
          >
            {showToken ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>

        {token.trim() && (
          <div
            className={`jwt-badge ${
              !jwtInfo.validFormat || jwtInfo.isExpired
                ? "jwt-badge-warn"
                : "jwt-badge-ok"
            }`}
          >
            {jwtInfo.validFormat ? (
              <>
                {jwtInfo.isExpired ? (
                  <ShieldAlert size={14} />
                ) : (
                  <ShieldCheck size={14} />
                )}
                <span>
                  {jwtInfo.email ?? jwtInfo.sub ?? "Valid JWT"}
                  {jwtInfo.expiresAtLabel
                    ? jwtInfo.isExpired
                      ? ` · Expired (${jwtInfo.expiresAtLabel})`
                      : ` · Expires ${jwtInfo.expiresAtLabel}`
                    : ""}
                </span>
              </>
            ) : (
              <>
                <ShieldAlert size={14} />
                <span>Invalid JWT format (expected 3 dot-separated segments)</span>
              </>
            )}
          </div>
        )}
      </div>

      <div className="field-row">
        <div className="field-group">
          <label htmlFor="model-input">Realtime Model</label>
          <input
            id="model-input"
            type="text"
            value={model}
            onChange={(e) => onModelChange(e.target.value)}
            disabled={isBusy}
            placeholder="gpt-realtime-2.1"
          />
        </div>

        <div className="field-group">
          <label htmlFor="mode-select">Session Mode</label>
          <select
            id="mode-select"
            value={mode}
            onChange={(e) => onModeChange(e.target.value as SessionMode)}
            disabled={isBusy}
          >
            <option value="transcription">Transcription Only</option>
            <option value="translate">Live Translate (Multilingual)</option>
            <option value="assistant">Two-Way Voice + Transcript</option>
          </select>
        </div>
      </div>

      <div className="field-row">
        <div className="field-group">
          <label htmlFor="stt-model-select">Transcription Model</label>
          <select
            id="stt-model-select"
            value={transcriptionModel}
            onChange={(e) => onTranscriptionModelChange(e.target.value)}
            disabled={isBusy}
          >
            <option value="gpt-4o-transcribe">gpt-4o-transcribe (Best Multilingual)</option>
            <option value="gpt-4o-mini-transcribe">gpt-4o-mini-transcribe (Fast)</option>
            <option value="whisper-1">whisper-1</option>
          </select>
        </div>

        <div className="field-group">
          <label htmlFor="input-lang-select">Spoken Language</label>
          <select
            id="input-lang-select"
            value={inputLanguage}
            onChange={(e) => onInputLanguageChange(e.target.value)}
            disabled={isBusy}
          >
            <option value="auto">Auto-Detect (Multilingual)</option>
            <option value="en">English (en)</option>
            <option value="hi">Hindi (hi)</option>
            <option value="te">Telugu (te)</option>
            <option value="ta">Tamil (ta)</option>
            <option value="kn">Kannada (kn)</option>
            <option value="ml">Malayalam (ml)</option>
            <option value="es">Spanish (es)</option>
            <option value="fr">French (fr)</option>
            <option value="de">German (de)</option>
            <option value="ja">Japanese (ja)</option>
            <option value="zh">Chinese (zh)</option>
            <option value="ar">Arabic (ar)</option>
          </select>
        </div>
      </div>

      {mode === "translate" && (
        <div className="field-group">
          <label htmlFor="target-lang-input">Translate Output To</label>
          <input
            id="target-lang-input"
            type="text"
            value={targetLanguage}
            onChange={(e) => onTargetLanguageChange(e.target.value)}
            disabled={isBusy}
            placeholder="English"
          />
        </div>
      )}

      {errorMessage && <div className="error-banner">{errorMessage}</div>}

      <div className="action-row">
        {status === "connected" || status === "connecting" ? (
          <button
            type="button"
            className="btn btn-danger"
            onClick={onDisconnect}
          >
            <Plug size={16} />
            <span>{status === "connecting" ? "Cancel" : "Disconnect"}</span>
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            onClick={onConnect}
            disabled={!token.trim()}
          >
            <PlugZap size={16} />
            <span>Connect &amp; Start Mic</span>
          </button>
        )}

        <button
          type="button"
          className={`btn btn-secondary ${isMuted ? "btn-muted" : ""}`}
          onClick={onToggleMute}
          disabled={status !== "connected"}
          title={isMuted ? "Unmute microphone" : "Mute microphone"}
        >
          {isMuted ? <MicOff size={16} /> : <Mic size={16} />}
          <span>{isMuted ? "Unmute" : "Mute"}</span>
        </button>
      </div>
    </section>
  );
};
