import { InputHTMLAttributes } from "react";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export function Input({ label, error, className = "", ...props }: InputProps) {
  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label className="text-xs font-mono text-gray-600 font-medium">{label}</label>
      )}
      <input
        className={[
          "border border-gray-300 rounded px-3 py-2 text-sm font-mono",
          "focus:outline-none focus:border-gray-500",
          error ? "border-red-400" : "",
          className,
        ].join(" ")}
        {...props}
      />
      {error && <p className="text-xs text-red-600 font-mono">{error}</p>}
    </div>
  );
}
