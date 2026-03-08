import type { Message } from "@/types";
import { CitationList } from "./CitationList";

interface MessageBubbleProps {
  message: Message;
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === "user";

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"} mb-4`}>
      <div
        className={[
          "max-w-[75%] rounded px-4 py-3 text-sm font-mono",
          isUser
            ? "bg-gray-900 text-white"
            : "bg-white border border-gray-200 text-gray-800",
        ].join(" ")}
      >
        <p className="whitespace-pre-wrap">{message.content}</p>
        {!isUser && message.citations && message.citations.length > 0 && (
          <CitationList citations={message.citations} />
        )}
      </div>
    </div>
  );
}
