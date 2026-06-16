import { useEffect } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { CalendarDays, CircleHelp } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/", label: "Stakeholder dashboard", shortLabel: "Stakeholder", end: true },
  { to: "/captain", label: "Captain workspace", shortLabel: "Captain", end: false },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (!hash) return;
    window.requestAnimationFrame(() => {
      document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start" });
    });
  }, [hash, pathname]);

  function isActiveRoute(to: string) {
    if (to === "/") return pathname === "/" || pathname.startsWith("/sites/");
    if (to === "/captain") return pathname === "/captain" || pathname.startsWith("/draw");
    return pathname === to || pathname.startsWith(`${to}/`);
  }

  return (
    <TooltipProvider delayDuration={200}>
      <div className="min-h-screen bg-background text-foreground">
        <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-[1560px] items-center justify-between gap-4 px-4">
            <Link to="/" className="flex items-center gap-2 group">
              <span className="grid h-9 w-20 place-items-center overflow-hidden rounded-sm border bg-white shadow-sm">
                <img
                  src="/pop-logo.webp"
                  alt=""
                  className="h-full w-full object-contain"
                  aria-hidden="true"
                />
              </span>
              <span className="hidden text-base font-semibold tracking-tight sm:inline">
                POP Movement Agroforestry — Satellite MRV
              </span>
              <span className="text-sm font-semibold tracking-tight sm:hidden">POP MRV</span>
            </Link>
            <nav className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-7 md:flex">
              {NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={() =>
                    cn(
                      "relative flex h-14 items-center px-1 text-sm font-semibold transition-colors",
                      isActiveRoute(item.to)
                        ? "text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-1 after:bg-[hsl(var(--earth))]"
                        : "text-muted-foreground hover:text-foreground"
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <div className="flex items-center gap-1.5">
              <div className="hidden items-center rounded-sm border bg-background p-1 lg:flex">
                <span className="px-2 text-[11px] font-semibold text-muted-foreground">View as</span>
                {NAV.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={cn(
                      "rounded-sm px-2.5 py-1.5 text-xs font-bold transition-colors",
                      isActiveRoute(item.to)
                        ? "bg-[hsl(var(--earth))] text-white"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    )}
                  >
                    {item.shortLabel}
                  </Link>
                ))}
              </div>
              <div className="hidden h-9 items-center gap-2 rounded-sm border border-input bg-background px-3 text-xs font-medium text-muted-foreground sm:flex">
                <CalendarDays className="h-4 w-4" />
                Jan 2020-present
              </div>
              <Button asChild variant="ghost" size="sm" className="h-9 rounded-sm px-2 text-xs">
                <Link to="/#methodology">
                  <CircleHelp className="h-4 w-4" />
                  <span className="hidden lg:inline">Help</span>
                </Link>
              </Button>
            </div>
          </div>
          <nav className="flex h-10 items-center justify-center gap-8 border-t bg-card md:hidden">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={() =>
                  cn(
                    "relative flex h-10 items-center px-1 text-sm font-semibold transition-colors",
                    isActiveRoute(item.to)
                      ? "text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-[hsl(var(--earth))]"
                      : "text-muted-foreground hover:text-foreground"
                  )
                }
              >
                {item.shortLabel}
              </NavLink>
            ))}
          </nav>
        </header>

        <main className="mx-auto max-w-[1560px] px-4 py-4">{children}</main>
      </div>
    </TooltipProvider>
  );
}
