import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, MessageSquareText, Trash2 } from "lucide-react";
import { TranscriptItem } from "../types/realtime";

interface TranscriptFeedProps {
  items: TranscriptItem[];
  onClear: () => void;
}

export const TranscriptFeed: React.FC<TranscriptFeedProps> = ({
  items,
  onClear,
}) => {
  const bottomRef = useRef<HTMLDivElement | null>(null);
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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [cleanParagraph]);

  const handleCopy = async () => {
    if (!cleanParagraph) return;
    await navigator.clipboard.writeText(cleanParagraph);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleExport = () => {
    if (!cleanParagraph) return;
    const blob = new Blob([cleanParagraph], { type: "text/plain;charset=utf-8" });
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
            onClick={handleCopy}
            disabled={!cleanParagraph}
            title="Copy clean text"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
          <button
            type="button"
            className="icon-text-btn"
            onClick={handleExport}
            disabled={!cleanParagraph}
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
        {!cleanParagraph ? (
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
              {cleanParagraph}
              {isStreaming && <span className="streaming-cursor" />}
            </p>
          </div>
        )}
        <div ref={bottomRef} />
      </div>
    </section>
  );
};
