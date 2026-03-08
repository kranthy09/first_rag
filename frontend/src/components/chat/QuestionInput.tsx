"use client";

import { useState, KeyboardEvent, useRef, useEffect } from "react";
import { Button } from "@/components/ui/Button";

interface QuestionInputProps {
  onSubmit: (question: string) => void;
  loading: boolean;
}

export function QuestionInput({ onSubmit, loading }: QuestionInputProps) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [value]);

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  function submit() {
    const q = value.trim();
    if (!q || loading) return;
    onSubmit(q);
    setValue("");
  }

  return (
    <div className="border-t border-gray-200 px-4 py-3 bg-white flex items-end gap-2">
      <textarea
        ref={textareaRef}
        rows={1}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={loading}
        placeholder="Ask a question… (Enter to send, Shift+Enter for newline)"
        className={[
          "flex-1 resize-none border border-gray-300 rounded px-3 py-2 text-sm font-mono",
          "focus:outline-none focus:border-gray-500 overflow-hidden",
          "disabled:opacity-50",
        ].join(" ")}
      />
      <Button
        onClick={submit}
        disabled={!value.trim()}
        loading={loading}
        size="md"
      >
        Send
      </Button>
    </div>
  );
}
