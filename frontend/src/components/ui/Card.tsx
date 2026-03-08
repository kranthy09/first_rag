interface CardProps {
  title?: string;
  children: React.ReactNode;
  padding?: "sm" | "md" | "lg";
  className?: string;
}

const paddingClasses: Record<string, string> = {
  sm: "p-3",
  md: "p-5",
  lg: "p-8",
};

export function Card({ title, children, padding = "md", className = "" }: CardProps) {
  return (
    <div
      className={[
        "bg-white border border-gray-200 rounded",
        paddingClasses[padding],
        className,
      ].join(" ")}
    >
      {title && (
        <h2 className="text-sm font-mono font-semibold text-gray-800 mb-4 pb-3 border-b border-gray-100">
          {title}
        </h2>
      )}
      {children}
    </div>
  );
}
