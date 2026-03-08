import { Badge } from "@/components/ui/Badge";

interface StatusBadgeProps {
  status: string;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  if (status === "pending" || status === "processing") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-mono text-amber-600">
        <span className="animate-pulse">Indexing&hellip;</span>
      </span>
    );
  }
  if (status === "indexed") return <Badge variant="green">Indexed</Badge>;
  if (status === "error") return <Badge variant="red">Error</Badge>;
  return <Badge variant="gray">{status}</Badge>;
}
