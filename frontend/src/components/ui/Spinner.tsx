interface SpinnerProps {
  size?: "sm" | "md" | "lg";
}

const sizeClasses: Record<string, string> = {
  sm: "h-3 w-3 border",
  md: "h-5 w-5 border-2",
  lg: "h-8 w-8 border-2",
};

export function Spinner({ size = "md" }: SpinnerProps) {
  return (
    <span
      className={[
        "inline-block rounded-full border-gray-300 border-t-gray-700 animate-spin",
        sizeClasses[size],
      ].join(" ")}
      aria-label="Loading"
    />
  );
}
