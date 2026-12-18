import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, MessageSquareText, Sparkles, Trash2 } from "lucide-react";
import { TranscriptItem } from "../types/realtime";
import { correctTranscriptGrammar } from "../utils/grammarClient";

interface TranscriptFeedProps {
  items: TranscriptItem[];
  languageHint?: string;
  onClear: () => void;
}

export const TranscriptFeed: React.FC<TranscriptFeedProps> = ({
  items,
  languageHint,
  onClear,
}) => {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [correctedText, setCorrectedText] = useState<string | null>(null);
  const [isCheckingGrammar, setIsCheckingGrammar] = useState(false);
  const [grammarStatus, setGrammarStatus] = useState<string | null>(null);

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

  const displayedText = correctedText ?? cleanParagraph;

  useEffect(() => {
    setCorrectedText(null);
    setGrammarStatus(null);
  }, [cleanParagraph]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [displayedText]);

  const handleGrammarCheck = async () => {
    if (!cleanParagraph || isCheckingGrammar) return;
    setIsCheckingGrammar(true);
    setGrammarStatus(null);
    try {
      const res = await correctTranscriptGrammar(cleanParagraph, languageHint);
      setCorrectedText(res.corrected_text);
      if (res.used_fallback) {
        setGrammarStatus("Preserved original");
      } else if (res.applied_corrections.length > 0) {
        setGrammarStatus(
          `${res.applied_corrections.length} fix${res.applied_corrections.length === 1 ? "" : "es"} (${res.language})`
        );
      } else {
        setGrammarStatus(`Clean (${res.language})`);
      }
    } catch {
      setGrammarStatus("Check unavailable");
    } finally {
      setIsCheckingGrammar(false);
    }
  };

  const handleCopy = async () => {
    if (!displayedText) return;
    await navigator.clipboard.writeText(displayedText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleExport = () => {
    if (!displayedText) return;
    const blob = new Blob([displayedText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audiostream-transcript-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="panel-card transcript-card">
      <div className="panel-header">
        <div className="panel-title-group">
          <MessageSquareText size={16} className="accent-icon" />
          <h2>Live Transcript</h2>
        </div>

        <div className="toolbar-actions">
          <button
            type="button"
            className="icon-text-btn"
            onClick={() => void handleGrammarCheck()}
            disabled={!cleanParagraph || isStreaming || isCheckingGrammar}
            title="Run offline grammar & normalization check"
          >
            <Sparkles size={14} />
            <span>
              {isCheckingGrammar ? "Checking..." : grammarStatus ?? "Fix Grammar"}
            </span>
          </button>
          <button
            type="button"
            className="icon-text-btn"
            onClick={handleCopy}
            disabled={!displayedText}
            title="Copy clean text"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
          <button
            type="button"
            className="icon-text-btn"
            onClick={handleExport}
            disabled={!displayedText}
            title="Download .txt"
          >
            <Download size={14} />
            <span>Export</span>
          </button>
          <button
            type="button"
            className="icon-text-btn"
            onClick={onClear}
            disabled={items.length === 0}
            title="Clear transcript"
          >
            <Trash2 size={14} />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="transcript-scroll">
        {!displayedText ? (
          <div className="empty-state">
            <p className="empty-title">Ready to listen</p>
            <p className="empty-subtitle">
              Tap <strong>Connect &amp; Start Mic</strong> below and start speaking.
              Your words will appear here as clean sentences ready to copy anywhere.
            </p>
          </div>
        ) : (
          <div className="prose-transcript">
            <p className="prose-text">
              {displayedText}
              {isStreaming && <span className="streaming-cursor" />}
            </p>
          </div>
        )}
        <div ref={bottomRef} />
      </div>
    </section>
  );
};
