export interface Document {
  id: number;
  name: string;
  mime_type: string;
  size_bytes: number;
  role: "source" | "template";
  agentset_namespace_id: string | null;
  status: "pending" | "processing" | "indexed" | "error";
  created_at: string;
  indexed_at: string | null;
}

export interface Session {
  id: string;
  name: string;
  doc_ids: number[];
  created_at: string;
  updated_at: string;
}

export interface Citation {
  index: number;
  text: string;
  doc_name: string;
  page: string | null;
}

export interface Message {
  id: number;
  session_id: string;
  role: "user" | "assistant";
  content: string;
  citations: Citation[] | null;
  created_at: string;
}

export interface SessionWithMessages extends Session {
  messages: Message[];
}

export interface FitCandidate {
  name: string;
  doc_id: number;
  verdict: "fit" | "unfit";
  score: number;
  reasoning: string;
}

export interface FitAnalysisResult {
  candidates: FitCandidate[];
}

export interface DocGenerationResult {
  content: string;
}

export interface Analysis {
  id: number;
  session_id: string;
  type: "fit_analysis" | "doc_generation";
  status: "pending" | "running" | "done" | "error";
  result: FitAnalysisResult | DocGenerationResult | null;
  error_msg: string | null;
  created_at: string;
}
