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
  const [websites, setWebsites] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const tags = useRef<HTMLUListElement>(null);
  const full = websites.length >= maxDomains;
  const pending = splitWebsites(draft).map(website);
  const ready = new Set([...websites, ...pending.filter(Boolean)]).size;

  function edit(value: string) {
    setDraft(value);
    setError("");
  }

  function validate(value: string) {
    const hosts = splitWebsites(value).map(website);
    const domains = Array.from(new Set([...websites, ...hosts]));
    if (hosts.includes("") || (!hosts.length && value.trim()) || !domains.length) {
      setError("Enter a public website like stripe.com. Separate multiple websites with commas.");
    } else if (domains.length > maxDomains) {
      setError("Enter up to " + maxDomains + " websites per batch.");
    } else {
      return domains;
    }
    input.current?.focus();
  }

  function add(value: string) {
    const domains = validate(value);
    if (!domains) return;
    if (domains.length === websites.length) {
      setError("This website is already in the batch.");
      input.current?.select();
      return;
    }
    setWebsites(domains);
    edit("");
    input.current?.focus();
    requestAnimationFrame(() => {
      if (tags.current) tags.current.scrollTop = tags.current.scrollHeight;
    });
  }

  function remove(host: string) {
    setWebsites(websites.filter(site => site !== host));
    setError("");
    input.current?.focus();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (isLoading) return;
    const domains = validate(draft);
    if (domains) onEnrich(domains);
  }

  return (
    <div className="min-h-[calc(100dvh-3.5rem)] bg-[#eff4fc] pb-12">
      <div className="entry-hero">
        <div className="relative mx-auto max-w-4xl px-5 pb-12 pt-4 sm:px-8 sm:pb-16 sm:pt-7">
          <div className="page-enter relative z-10 max-w-xl">
            {onBack && <button type="button" onClick={onBack} className="mb-2 flex items-center gap-2 text-sm font-semibold text-blue-100 hover:text-white focus-visible:outline-white">
              <ArrowLeft size={18} aria-hidden /> Back to results
            </button>}
            <h2 className="text-[clamp(1.375rem,6.8vw,2.25rem)] font-bold leading-tight tracking-tight text-white">Find people for <span className="text-[#64eac8]">outreach</span></h2>
            <p className="mt-1.5 max-w-lg text-sm leading-5 text-blue-50 sm:text-base">
              Enter a website to find team members, public contacts and company information with sources.
            </p>
          </div>
          <div aria-hidden className="entry-orbit hidden min-[850px]:grid" data-ready={ready > 0}>
            <Building2 size={44} />
            <span><UserRound /></span><span><Mail /></span><span><UserRound /></span>
          </div>
        </div>
      </div>
      <div className="relative mx-auto -mt-8 max-w-4xl px-4 sm:-mt-10 sm:px-8">
        <form onSubmit={submit} className="page-enter rounded-2xl border border-blue-100 bg-white px-4 pt-4 shadow-[0_12px_42px_-14px_#102d6744] sm:px-7 sm:pt-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="website-0" className="text-lg font-bold sm:text-xl">Company website</label>
            <span className="text-sm font-medium tabular-nums text-slate-600" aria-live="polite">{ready} of {maxDomains} ready</span>
          </div>
          <div className="rounded-xl border-2 border-slate-300 px-3 focus-within:border-blue-600 focus-within:ring-4 focus-within:ring-blue-100 has-[[aria-invalid=true]]:border-rose-600">
            {websites.length > 0 && (
              <ul ref={tags} aria-label="Added websites" className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto p-1 pt-3">
                {websites.map(host => (
                  <li key={host} className="record-body inline-flex max-w-full items-center gap-1 rounded-full bg-blue-50 pl-3 text-sm font-medium text-blue-950 ring-1 ring-inset ring-blue-200">
                    <span className="break-all">{host}</span>
                    <button type="button" aria-label={"Remove " + host} disabled={isLoading}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-blue-700 hover:bg-blue-100 active:bg-blue-200 focus-visible:outline-offset-[-2px]"
                      onClick={() => remove(host)}>
                      <X size={15} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex min-h-12 items-center gap-2">
              <Globe2 aria-hidden className="shrink-0 text-blue-700" size={20} />
              <input
                id="website-0" ref={input}
                autoCapitalize="none" autoComplete="off" spellCheck={false} inputMode="url"
                className="h-12 min-w-0 flex-1 scroll-mt-20 scroll-mb-48 bg-transparent text-base outline-none placeholder:text-slate-500 sm:scroll-mb-32"
                placeholder={full ? "Batch full" : websites.length ? "Another website" : "e.g. stripe.com"}
                value={draft}
                disabled={isLoading}
                readOnly={full}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "website-error website-help" : "website-help"}
                onChange={event => edit(event.target.value)}
                onKeyDown={event => {
                  if (event.nativeEvent.isComposing || !draft.trim()) return;
                  if (event.key === "Enter" || (event.key === "," && !/[/?#]/.test(draft))) {
                    event.preventDefault();
                    add(draft);
                  }
                }}
                onPaste={event => {
                  if (full) return;
                  const pasted = event.clipboardData.getData("text").trim();
                  const values = splitWebsites(pasted);
                  if (values.length < 2) return;
                  event.preventDefault();
                  const field = event.currentTarget;
                  const remaining = draft.slice(0, field.selectionStart ?? 0) + draft.slice(field.selectionEnd ?? 0);
                  const combined = [remaining.trim(), ...values].filter(Boolean).join(", ");
                  edit(combined);
                  add(combined);
                }}
              />
              {!error && pending.length > 0 && pending.every(Boolean) && (
                <CheckCircle2 aria-label="Valid website" className="shrink-0 text-emerald-700" size={20} />
              )}
              {draft && (
                <button type="button" disabled={isLoading} aria-label="Clear website"
                  className="grid h-10 w-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-rose-700"
                  onClick={() => { edit(""); input.current?.focus(); }}>
                  <X size={18} aria-hidden />
                </button>
              )}
            </div>
          </div>
          {error && <p role="alert" id="website-error" className="mt-2 text-sm font-medium text-rose-800">{error}</p>}
          <p id="website-help" className="mt-2 text-sm leading-5 text-slate-600">
            {full ? "Remove a website to add another." : "Press Enter to add a site or paste a comma-separated list."}{" "}
            {!websites.length && !draft && <button type="button" className="font-semibold text-blue-700 hover:underline" onClick={() => add("stripe.com")}>Try stripe.com</button>}
          </p>
          {profileSearchAvailable && (
            <p className="mt-1 text-sm text-slate-600">
              Profile searches use public names and company names on SerpAPI.
            </p>
          )}
          <div className="sticky bottom-0 z-10 mt-4 flex flex-col gap-2 border-t border-slate-200 bg-white py-3 sm:flex-row sm:items-center sm:justify-between sm:py-4">
            {isLoading ? <button type="button" className="secondary-button min-h-12 text-rose-800" onClick={onCancel}>Cancel</button> : !full && <button type="button" className="secondary-button min-h-12 text-blue-700" disabled={websites.length > 0 && !draft.trim()} onClick={() => add(draft)}>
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
