"use client";

import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Dispatch, FocusEvent, PointerEvent, ReactNode, SetStateAction } from "react";
import { ExternalLink, Info } from "lucide-react";

interface EvidenceBadgeProps {
  sourceUrl?: string | null;
  grounded?: boolean;
  label?: string;
  title?: string;
  prefix?: boolean;
}

type ActiveSource = { id: string; pinned: boolean } | null;
const SourcePreviewContext = createContext<{
  active: ActiveSource;
  setActive: Dispatch<SetStateAction<ActiveSource>>;
} | null>(null);

export function SourcePreviewProvider({ children, view }: { children: ReactNode; view: string }) {
  const [active, setActive] = useState<ActiveSource>(null);
  useLayoutEffect(() => setActive(null), [view]);
  const value = useMemo(() => ({ active, setActive }), [active]);
  return <SourcePreviewContext.Provider value={value}>{children}</SourcePreviewContext.Provider>;
}

export function isValidHttpUrl(stringToTest?: string | null): boolean {
  if (!stringToTest) return false;
  try {
    const url = new URL(stringToTest);
    return !url.username && !url.password && !url.port &&
      (url.protocol === "http:" || url.protocol === "https:") &&
      /\.[a-z]{2,63}$/i.test(url.hostname) && !/\.(internal|local|localhost)$/i.test(url.hostname);
  } catch {
    return false;
  }
}

export function EvidenceBadge({ sourceUrl, grounded = true, label, title = "Source details", prefix }: EvidenceBadgeProps) {
  if (!sourceUrl || !isValidHttpUrl(sourceUrl)) return null;
  const url = new URL(sourceUrl);
  const address = `${url.host}${url.pathname === "/" ? "" : url.pathname}`;
  const linkText = label || (address.length > 62 ? `${address.slice(0, 61)}…` : address);

  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 text-base">
      {prefix && <span className="text-slate-600">Source:</span>}
      <a
        href={sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex min-w-0 items-center gap-1 font-semibold text-[var(--accent)] hover:underline ${prefix ? "max-w-[calc(100%-6.5rem)]" : "max-w-full"}`}
      >
        <span className="truncate">{linkText}</span>
        <ExternalLink className="h-4 w-4 shrink-0" aria-hidden />
      </a>
      {(linkText !== sourceUrl || !grounded) && <SourceDetails url={sourceUrl} grounded={grounded} title={title} />}
      {!grounded && <span className="text-amber-800">Unconfirmed source</span>}
    </span>
  );
}

function SourceDetails({ url, grounded, title }: { url: string; grounded: boolean; title: string }) {
  const id = useId();
  const { active, setActive } = useContext(SourcePreviewContext)!;
  const open = active?.id === id;
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const hovered = useRef(false);
  const restoringFocus = useRef(false);

  const clearTimer = () => clearTimeout(timer.current);

  const preview = () => {
    setActive((current) => current?.pinned || current?.id === id ? current : { id, pinned: false });
  };

  const closePreviewIfOutside = () => {
    if (hovered.current || root.current?.contains(document.activeElement)) return;
    setActive((current) => current?.id === id && !current.pinned ? null : current);
  };

  const handlePointerEnter = (event: PointerEvent<HTMLSpanElement>) => {
    if (event.pointerType === "touch") return;
    hovered.current = true;
    clearTimer();
    if (open) return;
    timer.current = setTimeout(() => {
      const focusedPreview = document.activeElement?.closest('[data-source-open="true"]');
      if (!focusedPreview || focusedPreview === root.current) preview();
    }, 160);
  };

  const handlePointerLeave = (event: PointerEvent<HTMLSpanElement>) => {
    if (event.pointerType === "touch") return;
    hovered.current = false;
    clearTimer();
    timer.current = setTimeout(closePreviewIfOutside, 180);
  };

  const handleBlur = (event: FocusEvent<HTMLSpanElement>) => {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    clearTimer();
    timer.current = setTimeout(closePreviewIfOutside, 0);
  };

  useEffect(() => () => clearTimeout(timer.current), []);

  useLayoutEffect(() => {
    if (!open) return;
    const button = trigger.current;
    const details = popup.current;
    if (!button || !details) return;

    const position = () => {
      const edge = 8;
      const gap = 8;
      const { clientWidth: width, clientHeight: height } = document.documentElement;
      const anchor = button.getBoundingClientRect();
      const below = Math.max(0, height - anchor.bottom - gap - edge);
      const above = Math.max(0, anchor.top - gap - edge);
      const placeRight = width - anchor.right - gap - edge >= details.offsetWidth;
      const placeBelow = below >= details.scrollHeight + 2 || below >= above;
      details.style.maxHeight = `${placeRight ? height - edge * 2 : Math.min(height - edge * 2, placeBelow ? below : above)}px`;
      const bounds = details.getBoundingClientRect();
      const top = placeRight ? anchor.top - 8 : placeBelow ? anchor.bottom + gap : anchor.top - gap - bounds.height;
      const left = placeRight ? anchor.right + gap : anchor.left;
      details.style.top = `${Math.max(edge, Math.min(top, height - edge - bounds.height))}px`;
      details.style.left = `${Math.max(edge, Math.min(left, width - edge - bounds.width))}px`;
      details.style.visibility = "visible";
    };

    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      clearTimeout(timer.current);
      setActive((current) => current?.id === id ? null : current);
      restoringFocus.current = true;
      button.focus({ preventScroll: true });
      restoringFocus.current = false;
    };

    const dismissOutside = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Node && root.current?.contains(event.target)) return;
      setActive((current) => current?.id === id ? null : current);
    };

    let frame = 0;
    const schedulePosition = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        position();
      });
    };
    position();
    window.addEventListener("resize", schedulePosition);
    window.addEventListener("scroll", schedulePosition, true);
    document.addEventListener("keydown", dismiss);
    document.addEventListener("pointerdown", dismissOutside);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedulePosition);
      window.removeEventListener("scroll", schedulePosition, true);
      document.removeEventListener("keydown", dismiss);
      document.removeEventListener("pointerdown", dismissOutside);
    };
  }, [open, id, setActive, url, grounded]);

  return (
    <span
      ref={root}
      className="inline-flex"
      data-source-open={open}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onBlur={handleBlur}
    >
      <button
        ref={trigger}
        type="button"
        className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-slate-600 hover:bg-blue-50 hover:text-[var(--accent)] active:bg-blue-100 lg:h-8 lg:w-8"
        aria-label="Source details"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onFocus={() => {
          if (!restoringFocus.current) preview();
        }}
        onClick={() => {
          clearTimer();
          setActive((current) => current?.id === id && current.pinned ? null : { id, pinned: true });
        }}
      >
        <Info className="h-[18px] w-[18px]" aria-hidden />
      </button>
      {open && (
        <span
          id={id}
          ref={popup}
          role="region"
          aria-label="Source information"
          tabIndex={0}
          className="invisible fixed left-0 top-0 z-[60] block w-80 max-w-[calc(100vw-16px)] overflow-y-auto rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-700 shadow-lg"
        >
          <span className="block text-base font-bold text-slate-950">{title}</span>
          <span className="mt-1 block break-all">{url}</span>
          {!grounded && <span className="mt-2 block font-medium text-amber-800">Unconfirmed source</span>}
          <span className="mt-2 block border-t border-slate-200 pt-2">
            <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline">
              Open source <ExternalLink className="h-4 w-4" aria-hidden />
            </a>
          </span>
        </span>
      )}
    </span>
  );
}
