interface BadgeProps {
  variant?: "gray" | "green" | "yellow" | "red" | "blue";
  children: React.ReactNode;
}

const variantClasses: Record<string, string> = {
  gray: "bg-gray-100 text-gray-700 border-gray-200",
  green: "bg-green-50 text-green-700 border-green-200",
  yellow: "bg-yellow-50 text-yellow-700 border-yellow-200",
  red: "bg-red-50 text-red-700 border-red-200",
  blue: "bg-blue-50 text-blue-700 border-blue-200",
};

export function Badge({ variant = "gray", children }: BadgeProps) {
  return (
    <span
      className={[
        "inline-block px-2 py-0.5 text-xs font-mono border rounded",
        variantClasses[variant],
      ].join(" ")}
    >
      {children}
    </span>
  );
}
