import type {
  Analysis,
  Document,
  Message,
  Session,
  SessionWithMessages,
} from "@/types";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

async function apiFetch<T>(path: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, opts);
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail ?? body.error ?? detail;
    } catch {
      // ignore parse error
    }
    throw new Error(detail);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// Documents
export async function checkDuplicate(
  name: string
): Promise<{ duplicate: boolean; doc_id?: number }> {
  return apiFetch<{ duplicate: boolean; doc_id?: number }>(
    `/documents/check?name=${encodeURIComponent(name)}`
  );
}

export async function uploadDocument(
  file: File,
  role: "source" | "template" = "source"
): Promise<Document> {
  const form = new FormData();
  form.append("file", file);
  return apiFetch<Document>(`/documents?role=${role}`, {
    method: "POST",
    body: form,
  });
}

export async function listDocuments(): Promise<Document[]> {
  return apiFetch<Document[]>("/documents");
}

export async function getDocument(id: number): Promise<Document> {
  return apiFetch<Document>(`/documents/${id}`);
}

export async function getDocumentStatus(id: number): Promise<string> {
  const data = await apiFetch<{ status: string }>(`/documents/${id}/status`);
  return data.status;
}

export async function deleteDocument(id: number): Promise<void> {
  return apiFetch<void>(`/documents/${id}`, { method: "DELETE" });
}

// Sessions
export async function createSession(name: string, docIds: number[]): Promise<Session> {
  return apiFetch<Session>("/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, doc_ids: docIds }),
  });
}

export async function listSessions(): Promise<Session[]> {
  return apiFetch<Session[]>("/sessions");
}

export async function getSession(id: string): Promise<SessionWithMessages> {
  return apiFetch<SessionWithMessages>(`/sessions/${id}`);
}

export async function deleteSession(id: string): Promise<void> {
  return apiFetch<void>(`/sessions/${id}`, { method: "DELETE" });
}

// Analyses
export async function createAnalysis(
  sessionId: string,
  type: string
): Promise<Analysis> {
  return apiFetch<Analysis>(`/sessions/${sessionId}/analyses`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type }),
  });
}

export async function listAnalyses(sessionId: string): Promise<Analysis[]> {
  return apiFetch<Analysis[]>(`/sessions/${sessionId}/analyses`);
}

export async function getAnalysis(id: number): Promise<Analysis> {
  return apiFetch<Analysis>(`/analyses/${id}`);
}

// Chat
export async function sendMessage(sessionId: string, question: string): Promise<Message> {
  const data = await apiFetch<{ message: Message }>(`/sessions/${sessionId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  });
  return data.message;
}
