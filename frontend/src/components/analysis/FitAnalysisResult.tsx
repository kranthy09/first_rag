import type { FitAnalysisResult as FitResult } from "@/types";
import { Badge } from "@/components/ui/Badge";

interface FitAnalysisResultProps {
  result: FitResult;
}

export function FitAnalysisResult({ result }: FitAnalysisResultProps) {
  const { candidates } = result;

  return (
    <div>
      <div className="overflow-x-auto border border-gray-200 rounded">
        <table className="w-full text-sm font-mono">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                Document
              </th>
              <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                Verdict
              </th>
              <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                Score
              </th>
              <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                Reasoning
              </th>
            </tr>
          </thead>
          <tbody>
            {candidates.map((c, i) => (
              <tr
                key={c.doc_id}
                className={`border-b border-gray-100 last:border-0 ${
                  i % 2 === 0 ? "bg-white" : "bg-gray-50/50"
                }`}
              >
                <td className="px-4 py-3 font-medium text-gray-900 text-sm">
                  {c.name}
                </td>
                <td className="px-4 py-3">
                  <Badge variant={c.verdict === "fit" ? "green" : "red"}>
                    {c.verdict === "fit" ? "Fit" : "Unfit"}
                  </Badge>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <div className="w-16 h-1.5 bg-gray-200 rounded overflow-hidden">
                      <div
                        className={`h-full rounded ${
                          c.verdict === "fit"
                            ? "bg-green-500"
                            : "bg-red-400"
                        }`}
                        style={{ width: `${Math.min(c.score, 100)}%` }}
                      />
                    </div>
                    <span className="text-xs text-gray-600">{c.score}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-xs text-gray-600 max-w-sm">
                  {c.reasoning}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs font-mono text-gray-400 mt-2">
        {candidates.filter((c) => c.verdict === "fit").length} fit /{" "}
        {candidates.filter((c) => c.verdict === "unfit").length} unfit out of{" "}
        {candidates.length} documents
      </p>
    </div>
  );
}
