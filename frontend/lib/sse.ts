import {
  SSEEventStarted,
  SSEEventDomainStarted,
  SSEEventDomainCompleted,
  SSEEventDomainFailed,
  SSEEventCompleted,
} from "./types";

export interface StreamCallbacks {
  onStarted?: (data: SSEEventStarted) => void;
  onDomainStarted?: (data: SSEEventDomainStarted) => void;
  onDomainCompleted?: (data: SSEEventDomainCompleted) => void;
  onDomainFailed?: (data: SSEEventDomainFailed) => void;
  onCompleted?: (data: SSEEventCompleted) => void;
  onError?: (errorMessage: string) => void;
}

/**
 * Connects to the SSE endpoint /api/enrich/stream using fetch and ReadableStream reader.
 * Correctly buffers incoming network chunks to parse SSE frames split across boundaries.
 */
export async function streamEnrichment(
  domains: string[],
  callbacks: StreamCallbacks,
  signal?: AbortSignal,
  websiteOnly = false
): Promise<void> {
  let response: Response;

  try {
    response = await fetch("/api/enrich/stream", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ domains, website_only: websiteOnly }),
      signal,
      cache: "no-store",
    });
  } catch (err: unknown) {
    if (signal?.aborted) {
      callbacks.onError?.("Enrichment request was cancelled by user.");
      return;
    }
    const msg = err instanceof Error ? err.message : "Failed to connect to backend.";
    callbacks.onError?.(`Network error: ${msg}`);
    return;
  }

  if (!response.ok) {
    let errorDetail = `Server returned HTTP ${response.status}`;
    try {
      const errJson = await response.json();
      const detail: unknown = errJson?.detail;
      if (typeof detail === "string" && detail.trim()) {
        errorDetail = detail;
      } else if (Array.isArray(detail)) {
        const messages = detail.flatMap((entry) => typeof entry?.msg === "string" ? [entry.msg] : []);
        if (messages.length) errorDetail = messages.join(". ");
      }
    } catch {
      // ignore JSON parse failure on non-JSON error
    }
    callbacks.onError?.(errorDetail);
    return;
  }

  if (!response.body) {
    callbacks.onError?.("Response body is empty or streaming is unsupported by client.");
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      let delimiter: RegExpExecArray | null;
      while ((delimiter = /\r?\n\r?\n/.exec(buffer)) !== null) {
        const rawEvent = buffer.slice(0, delimiter.index);
        buffer = buffer.slice(delimiter.index + delimiter[0].length);

        parseAndDispatchEvent(rawEvent, callbacks);
      }
    }

    // Flush any remaining buffered frame
    buffer += decoder.decode();
    if (buffer.trim()) {
      parseAndDispatchEvent(buffer, callbacks);
    }
  } catch (err: unknown) {
    if (signal?.aborted) {
      callbacks.onError?.("Enrichment stream aborted by user.");
    } else {
      const msg = err instanceof Error ? err.message : "Error reading response stream";
      callbacks.onError?.(`Streaming connection interrupted: ${msg}`);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // reader might already be closed
    }
  }
}

function parseAndDispatchEvent(rawEvent: string, callbacks: StreamCallbacks) {
  const lines = rawEvent.split(/\r?\n/);
  let eventType = "message";
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith("event:")) {
      eventType = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).replace(/^ /, ""));
    }
  }

  if (!dataLines.length) return;

  try {
    const data = JSON.parse(dataLines.join("\n"));

    switch (eventType) {
      case "started":
        callbacks.onStarted?.(data as SSEEventStarted);
        break;
      case "domain_started":
        callbacks.onDomainStarted?.(data as SSEEventDomainStarted);
        break;
      case "domain_completed":
        callbacks.onDomainCompleted?.(data as SSEEventDomainCompleted);
        break;
      case "domain_failed":
        callbacks.onDomainFailed?.(data as SSEEventDomainFailed);
        break;
      case "completed":
        callbacks.onCompleted?.(data as SSEEventCompleted);
        break;
      default:
        break;
    }
  } catch {
    callbacks.onError?.("The server sent an unreadable update. Please try again.");
  }
}

