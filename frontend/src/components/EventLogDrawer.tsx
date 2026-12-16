import React, { useState } from "react";
import { ChevronDown, ChevronRight, Terminal, Trash2 } from "lucide-react";
import { RawEventLog } from "../types/realtime";

interface EventLogDrawerProps {
  events: RawEventLog[];
  onClear: () => void;
}

export const EventLogDrawer: React.FC<EventLogDrawerProps> = ({
  events,
  onClear,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <section className="panel-card drawer-card">
      <div
        className="panel-header clickable"
        onClick={() => setIsOpen((v) => !v)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") setIsOpen((v) => !v);
        }}
      >
        <div className="panel-title-group">
          {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          <Terminal size={15} className="accent-icon" />
          <h2>WebSocket Event Inspector</h2>
          <span className="count-pill">{events.length}</span>
        </div>

        {isOpen && (
          <button
            type="button"
            className="icon-text-btn"
            onClick={(e) => {
              e.stopPropagation();
              onClear();
            }}
          >
            <Trash2 size={13} />
            <span>Clear</span>
          </button>
        )}
      </div>

      {isOpen && (
        <div className="event-log-list">
          {events.length === 0 ? (
            <div className="event-empty">No events captured yet.</div>
          ) : (
            events
              .slice()
              .reverse()
              .map((ev) => (
                <div key={ev.id} className="event-row">
                  <span className={`dir-badge dir-${ev.direction}`}>
                    {ev.direction === "out" ? "OUT" : "IN"}
                  </span>
                  <span className="event-type">{ev.type}</span>
                  <span className="event-time">{ev.timestamp}</span>
                </div>
              ))
          )}
        </div>
      )}
    </section>
  );
};
