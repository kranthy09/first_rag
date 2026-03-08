import { Badge } from "@/components/ui/Badge";

interface StatusBadgeProps {
  status: string;
}

const statusMap: Record<string, { variant: "gray" | "green" | "yellow" | "red"; label: string }> = {
  pending: { variant: "gray", label: "Pending" },
  processing: { variant: "yellow", label: "Processing" },
  indexed: { variant: "green", label: "Indexed" },
  error: { variant: "red", label: "Error" },
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const config = statusMap[status] ?? { variant: "gray", label: status };
  return <Badge variant={config.variant}>{config.label}</Badge>;
}
