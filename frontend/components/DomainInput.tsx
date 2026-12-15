"use client";

import { useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Building2, CheckCircle2, Globe2, LoaderCircle, Mail, Plus, UserRound, X } from "lucide-react";

interface DomainInputProps {
  profileSearchAvailable: boolean;
  onEnrich: (domains: string[]) => void;
  isLoading: boolean;
  maxDomains: number;
  onCancel: () => void;
  onBack?: () => void;
}

const DOMAIN_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

function website(value: string) {
  const raw = value.trim().replace(/\s*\.$/, "");
  if (!raw || /[\\\s]/.test(raw)) return "";
  try {
    const url = new URL(raw.includes("://") ? raw : "https://" + raw);
    const host = url.hostname;
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port ||
        host.length > 253 || !DOMAIN_PATTERN.test(host) || /\.(local|localhost|internal)$/.test(host)) return "";
    return host;
  } catch {
    return "";
  }
}

function splitWebsites(value: string) {
  // A single URL can have commas in its path or query.
  if (website(value)) return [value.trim()];
  return value.split(/[\r\n,]+/).map(entry => entry.trim()).filter(Boolean);
}

export function DomainInput({ onEnrich, profileSearchAvailable, isLoading, maxDomains, onCancel, onBack }: DomainInputProps) {
  const [rows, setRows] = useState([""]);
  const [error, setError] = useState<{ index: number; message: string }>();
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const entries = rows.map(row => splitWebsites(row).map(website));
  const domains = Array.from(new Set(entries.flat().filter(Boolean)));
  const ready = domains.length;

  function update(next: string[], focus?: number) {
    setRows(next);
    setError(undefined);
    if (focus !== undefined) requestAnimationFrame(() => inputs.current[focus]?.focus());
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (isLoading) return;
    const invalid = rows.findIndex((row, i) => row.trim() && (!entries[i].length || entries[i].includes("")));
    if (invalid >= 0 || !ready || ready > maxDomains) {
      const index = Math.max(invalid, 0);
      setError({ index, message: ready > maxDomains ? "Enter up to " + maxDomains + " websites per batch." :
        "Enter a public website like stripe.com. Separate multiple websites with commas." });
      inputs.current[index]?.focus();
      return;
    }
    onEnrich(domains);
  }

  return (
    <div className="min-h-[calc(100dvh-3.5rem)] bg-[#eff4fc] pb-12">
      <div className="entry-hero">
        <div className="relative mx-auto max-w-4xl px-5 pb-28 pt-12 sm:px-8 sm:pb-32 sm:pt-20">
          <div className="page-enter relative z-10 max-w-xl">
            {onBack && <button type="button" onClick={onBack} className="mb-5 flex items-center gap-2 font-semibold text-blue-100 hover:text-white focus-visible:outline-white">
              <ArrowLeft size={18} aria-hidden /> Back to results
            </button>}
            <h2 className="text-[clamp(1.5rem,8vw,2.5rem)] font-bold leading-tight tracking-tight text-white sm:text-5xl">Find the right people<span className="block text-[#64eac8]">for your outreach.</span></h2>
            <p className="mt-4 max-w-md text-base leading-relaxed text-blue-50 sm:text-lg">
              Enter a company website to find team members, public contacts and a summary with sources.
            </p>
          </div>
          <div aria-hidden className="entry-orbit hidden min-[850px]:grid" data-ready={ready > 0}>
            <Building2 size={44} />
            <span><UserRound /></span><span><Mail /></span><span><UserRound /></span>
          </div>
        </div>
      </div>
      <div className="relative mx-auto -mt-16 max-w-4xl px-4 sm:-mt-20 sm:px-8">
        <form onSubmit={submit} className="page-enter rounded-2xl border border-blue-100 bg-white p-5 shadow-[0_12px_42px_-14px_#102d6744] sm:p-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="website-0" className="text-lg font-bold sm:text-xl">Company website</label>
            <span className="text-sm font-medium tabular-nums text-slate-600" aria-live="polite">{ready} of {maxDomains} ready</span>
          </div>
          <div className="space-y-3">
            {rows.map((row, index) => {
              const valid = entries[index].length > 0 && entries[index].every(Boolean);
              const duplicate = valid && entries[index].every(host => entries.slice(0, index).flat().includes(host));
              return (
              <div key={index} className="record-body">
                <div className="flex min-h-14 items-center gap-3 rounded-xl border-2 border-slate-300 px-3 transition-colors focus-within:border-blue-600 focus-within:ring-4 focus-within:ring-blue-100 has-[[aria-invalid=true]]:border-rose-600 sm:px-4">
                  <Globe2 aria-hidden className="shrink-0 text-blue-700" size={21} />
                  <input
                    id={"website-" + index}
                    aria-label={index ? "Company website " + (index + 1) : undefined}
                    ref={(node) => { inputs.current[index] = node; }}
                    autoCapitalize="none" autoComplete="off" spellCheck={false} inputMode="url"
                    className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-slate-500 sm:text-lg"
                    placeholder="e.g. stripe.com"
                    value={row}
                    disabled={isLoading}
                    aria-invalid={error?.index === index}
                    aria-describedby={error?.index === index ? "website-error" : "website-help"}
                    onChange={(event) => update(rows.map((r, i) => i === index ? event.target.value : r))}
                    onPaste={(event) => {
                      const pasted = event.clipboardData.getData("text").trim();
                      const values = splitWebsites(pasted);
                      if (values.length < 2) return;
                      event.preventDefault();
                      const next = [...rows.slice(0, index), ...values, ...rows.slice(index + 1)].filter(v => v.trim());
                      if (next.length > maxDomains) {
                        setError({ index, message: "Paste up to " + maxDomains + " websites per batch." });
                      } else update(next, next.length - 1);
                    }}
                  />
                  {valid && <CheckCircle2 aria-label="Valid website" className="shrink-0 text-emerald-700" size={20} />}
                  {(rows.length > 1 || row) && <button type="button" disabled={isLoading} aria-label={rows.length > 1 ? "Remove website " + (index + 1) : "Clear website"}
                    className="grid h-10 w-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-rose-700"
                    onClick={() => update(rows.length === 1 ? [""] : rows.filter((_, i) => i !== index), Math.max(index - 1, 0))}>
                    <X size={18} aria-hidden />
                  </button>}
                </div>
                {error?.index === index ? <p role="alert" id="website-error" className="mt-2 text-sm font-medium text-rose-800">{error.message}</p> :
                  valid && <p className="mt-2 break-all text-sm font-medium text-emerald-800">{duplicate ? "Already added" : "Ready to search"} · {entries[index].join(", ")}</p>}
              </div>
              );
            })}
          </div>
          <p id="website-help" className="mt-3 text-sm leading-6 text-slate-600">
            Separate websites with commas or paste one per line.{" "}
            {!rows.some(r => r.trim()) && <button type="button" className="font-semibold text-blue-700 hover:underline" onClick={() => update(["stripe.com"], 0)}>Try stripe.com</button>}
          </p>
          {profileSearchAvailable && (
            <p className="mt-1 text-sm text-slate-600">
              Profile searches use public names and company names on SerpAPI.
            </p>
          )}
          <div className="mt-6 flex flex-col gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
            {isLoading ? <button type="button" className="secondary-button min-h-12 text-rose-800" onClick={onCancel}>Cancel</button> : rows.length < maxDomains && ready < maxDomains && <button type="button" className="secondary-button min-h-12 text-blue-700" onClick={() => update([...rows, ""], rows.length)}>
              <Plus size={18} aria-hidden /> Add website
            </button>}
            <button type="submit" disabled={isLoading} aria-busy={isLoading} className="run-button inline-flex h-12 w-full items-center justify-center gap-3 rounded-lg text-base font-semibold text-white sm:ml-auto sm:w-56">
              {isLoading ? <>Starting… <LoaderCircle size={18} aria-hidden className="motion-safe:animate-spin" /></> :
                <>Run enrichment <ArrowRight size={18} aria-hidden /></>}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
