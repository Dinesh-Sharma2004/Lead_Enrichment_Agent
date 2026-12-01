"use client";

import React, { useState } from "react";
import { Trash2, AlertCircle, LoaderCircle, Play } from "lucide-react";

interface DomainInputProps {
  onEnrich: (domains: string[]) => void;
  isLoading: boolean;
  maxDomains?: number;
}

const SAMPLE_DOMAINS = ["stripe.com", "supabase.com", "postman.com"];
const DOMAIN_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

export function DomainInput({ onEnrich, isLoading, maxDomains = 3 }: DomainInputProps) {
  const [text, setText] = useState<string>("");
  const [validationError, setValidationError] = useState<string | null>(null);

  const entries = text.split(/[\n,]+/).map((entry) => entry.trim()).filter(Boolean);
  const normalized = entries.map((entry) => entry.toLowerCase().replace(/^https?:\/\//, "").split(/[/?#:]/, 1)[0]);
  const domains = Array.from(new Set(normalized));

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value);
    setValidationError(null);
  };

  const handleLoadSamples = () => {
    setText(SAMPLE_DOMAINS.slice(0, maxDomains).join("\n"));
    setValidationError(null);
  };

  const handleClear = () => {
    setText("");
    setValidationError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setValidationError(null);

    if (domains.length === 0) {
      setValidationError("Please enter at least one valid domain (e.g. stripe.com).");
      return;
    }

    // SSRF / Localhost check
    const invalid = domains.find(
      (d) =>
        d === "localhost" ||
        d.startsWith("127.") ||
        d.startsWith("192.168.") ||
        d.startsWith("10.") ||
        d === "metadata.google.internal"
    );
    if (invalid) {
      setValidationError(`Domain '${invalid}' is a private or restricted destination.`);
      return;
    }

    const invalidIndex = normalized.findIndex((domain) => !DOMAIN_PATTERN.test(domain));
    if (invalidIndex !== -1) {
      setValidationError(`Enter a valid domain for “${entries[invalidIndex]}”.`);
      return;
    }
    if (domains.length > maxDomains) {
      setValidationError(`Enter up to ${maxDomains} domains. You entered ${domains.length}.`);
      return;
    }
    onEnrich(domains);
  };

  const domainCount = domains.filter((domain) => DOMAIN_PATTERN.test(domain)).length;

  return (
    <form onSubmit={handleSubmit} className="dashboard-panel page-enter mx-auto max-w-3xl p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <label htmlFor="domains-textarea" className="text-sm font-semibold">
            Company domains
          </label>
          <p id="domains-hint" className="mt-0.5 text-xs text-slate-600">
            Enter up to {maxDomains} domains, one per line or separated by commas.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleLoadSamples}
            disabled={isLoading}
            className="secondary-button"
          >
            Try examples
          </button>

          {text && (
            <button
              type="button"
              onClick={handleClear}
              disabled={isLoading}
              className="secondary-button"
            >
              <Trash2 className="w-3 h-3" aria-hidden />
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="relative">
        <textarea
          id="domains-textarea"
          value={text}
          onChange={handleTextChange}
          placeholder="e.g.&#10;stripe.com&#10;notion.so&#10;linear.app"
          rows={4}
          disabled={isLoading}
          aria-invalid={Boolean(validationError)}
          aria-describedby={validationError ? "domains-hint domains-error" : "domains-hint"}
          className="block w-full resize-y rounded-lg border border-slate-300 bg-white p-3.5 pb-8 font-mono text-sm placeholder:text-slate-500 disabled:bg-slate-50"
        />

        <div className="absolute bottom-3 right-4 pointer-events-none text-xs tabular-nums text-slate-600">
          {domainCount} / {maxDomains} domains
        </div>
      </div>

      {validationError && (
        <div id="domains-error" role="alert" className="mt-2.5 p-2.5 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden />
          <span>{validationError}</span>
        </div>
      )}

      <div className="mt-4 flex justify-end">
        <button
          type="submit"
          disabled={isLoading || entries.length === 0}
          aria-busy={isLoading}
          className="run-button flex h-10 w-full items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:aria-[busy=false]:opacity-60 sm:w-44"
        >
          {isLoading ? (
            <>
              <LoaderCircle className="h-4 w-4 motion-safe:animate-spin" aria-hidden />
              Enriching…
            </>
          ) : (
            <>
              <Play className="h-4 w-4" aria-hidden />
              Run enrichment
            </>
          )}
        </button>
      </div>
    </form>
  );
}

