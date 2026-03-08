"use client";

import { useEffect, useRef } from "react";
import type { Message, Analysis } from "@/types";
import { MessageBubble } from "./MessageBubble";
import { AnalysisTimelineCard } from "@/components/analysis/AnalysisTimelineCard";

export type TimelineItem =
  | { kind: "message"; data: Message }
  | { kind: "analysis"; data: Analysis };

interface ChatWindowProps {
  items: TimelineItem[];
  sessionId: string;
  thinking?: boolean;
}

function ThinkingBubble() {
  return (
    <div className="flex justify-start mb-4">
      <div className="bg-white border border-gray-200 rounded px-4 py-3 flex items-center gap-1.5">
        <span
          className="w-2 h-2 rounded-full bg-gray-400 animate-bounce"
          style={{ animationDelay: "0ms", animationDuration: "900ms" }}
        />
        <span
          className="w-2 h-2 rounded-full bg-gray-400 animate-bounce"
          style={{ animationDelay: "150ms", animationDuration: "900ms" }}
        />
        <span
          className="w-2 h-2 rounded-full bg-gray-400 animate-bounce"
          style={{ animationDelay: "300ms", animationDuration: "900ms" }}
        />
        <span className="text-xs font-mono text-gray-400 ml-1">
          Searching documents…
        </span>
      </div>
    </div>
  );
}

export function ChatWindow({
  items,
  sessionId,
  thinking = false,
}: ChatWindowProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [items, thinking]);

  if (items.length === 0 && !thinking) {
    return (
      <div className="flex-1 flex items-center justify-center text-gray-400 text-sm font-mono">
        Ask a question to get started.
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-6 py-4 bg-gray-50">
      {items.map((item) =>
        item.kind === "message" ? (
          <MessageBubble key={`msg-${item.data.id}`} message={item.data} />
        ) : (
          <AnalysisTimelineCard
            key={`analysis-${item.data.id}`}
            analysis={item.data}
            sessionId={sessionId}
          />
        )
      )}
      {thinking && <ThinkingBubble />}
      <div ref={bottomRef} />
    </div>
  );
}
