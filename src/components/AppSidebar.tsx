import { useEffect, useRef } from "react";
import { Database, Info, PlayCircle, X } from "lucide-react";
import type { NavPage } from "../types";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface AppSidebarProps {
  activePage: NavPage;
  mobileOpen: boolean;
  onNavigate: (page: NavPage) => void;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavPage;
  label: string;
  Icon: typeof PlayCircle;
}> = [
  { id: "about", label: "About Us", Icon: Info },
  { id: "scraper", label: "Live Scraper", Icon: PlayCircle },
  { id: "results", label: "Scraped Results", Icon: Database },
];

export function LeadForgeMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="var(--color-foreground)" />
      <path d="M9 9.5h7.2v4.4h-3.4v8.6H9V9.5Z" fill="var(--color-primary-foreground)" />
      <path d="M18.2 14.2h4.4l-3.5 8.3h-4.2l3.3-8.3Z" fill="var(--color-primary)" />
    </svg>
  );
}

function NavList({
  activePage,
  onNavigate,
}: {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
}) {
  return (
    <>
      {NAV_ITEMS.map(({ id, label, Icon }) => {
        const active = activePage === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            aria-current={active ? "page" : undefined}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
              active
                ? "bg-primary-soft font-semibold text-primary"
                : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
    </>
  );
}

export function AppSidebar({
  activePage,
  mobileOpen,
  onNavigate,
  onCloseMobile,
}: AppSidebarProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onCloseMobile);
  onCloseRef.current = onCloseMobile;

  useEffect(() => {
    if (!mobileOpen) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)
      );
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const inside = dialogRef.current.contains(active);
      if (event.shiftKey) {
        if (!inside || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [mobileOpen]);

  return (
    <>
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-border bg-surface md:flex">
        <div className="flex h-16 items-center gap-2.5 px-5">
          <LeadForgeMark />
          <span className="font-display text-[17px] font-bold tracking-tight text-foreground">
            LeadForge
          </span>
        </div>
        <nav
          className="flex-1 space-y-1 px-3 py-3"
          aria-label="Primary navigation"
        >
          <NavList activePage={activePage} onNavigate={onNavigate} />
        </nav>
      </aside>

      {mobileOpen && (
        <div
          ref={dialogRef}
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="absolute inset-0 bg-foreground/35 backdrop-blur-[2px]"
            aria-hidden="true"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 flex h-full w-64 max-w-[82vw] flex-col border-r border-border bg-surface shadow-xl">
            <div className="flex h-16 items-center justify-between gap-3 border-b border-border px-5">
              <div className="flex items-center gap-2.5">
                <LeadForgeMark />
                <span className="font-display text-[17px] font-bold tracking-tight text-foreground">
                  LeadForge
                </span>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                aria-label="Close navigation menu"
                onClick={onCloseMobile}
                className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <nav
              className="flex-1 space-y-1 px-3 py-3"
              aria-label="Mobile navigation"
            >
              <NavList activePage={activePage} onNavigate={onNavigate} />
            </nav>
          </aside>
        </div>
      )}
    </>
  );
}
