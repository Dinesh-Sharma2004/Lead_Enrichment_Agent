"use client";

import React from "react";
import { ExternalLink } from "lucide-react";

interface EvidenceBadgeProps {
  sourceUrl?: string | null;
  grounded?: boolean;
  label?: string;
}

export function isValidHttpUrl(stringToTest?: string | null): boolean {
  if (!stringToTest) return false;
  try {
    const url = new URL(stringToTest);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function EvidenceBadge({ sourceUrl, grounded = true, label }: EvidenceBadgeProps) {
  if (!sourceUrl || !isValidHttpUrl(sourceUrl)) return null;
  const url = new URL(sourceUrl);
  return (
    <a
      href={sourceUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 underline underline-offset-2 max-w-full"
      title={sourceUrl}
    >
      <span className="truncate">
        {label || (grounded ? `${url.hostname}${url.pathname === "/" ? "" : url.pathname}` : "Unconfirmed source")}
      </span>
      <ExternalLink className="w-2.5 h-2.5 flex-shrink-0" aria-hidden />
    </a>
  );
}

export function ProcessedUrlsList({ urls }: { urls: string[] }) {
  if (!urls || urls.length === 0) {
    return <span className="text-xs text-slate-400">No pages crawled</span>;
  }

  return (
    <div className="flex flex-wrap gap-1.5 mt-1">
      {urls.map((url, idx) => {
        const isUrl = isValidHttpUrl(url);
        return isUrl ? (
          <a
            key={idx}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-slate-800 text-sky-400 hover:text-sky-300 border border-slate-700 transition-colors"
          >
            <span className="truncate max-w-[200px]">{url}</span>
            <ExternalLink className="w-2.5 h-2.5 flex-shrink-0" />
          </a>
        ) : (
          <span
            key={idx}
            className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700"
          >
            {url}
          </span>
        );
      })}
    </div>
  );
}

