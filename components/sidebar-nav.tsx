"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  MessageCircle,
  BookOpen,
  Headphones,
  BarChart2,
  Brain,
  CalendarDays,
  Type,
  Settings,
  LogIn,
  Compass
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/components/auth-provider";
import { AuthControls } from "@/components/auth-controls";
import { ThemeToggle } from "@/components/theme-toggle";
import { suiteAccountLink } from "@/lib/suite-auth";

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/prepare", label: "Prepare", icon: Compass },
  { href: "/chat", label: "Chat", icon: MessageCircle },
  { href: "/plan", label: "Plan", icon: CalendarDays },
  { href: "/review", label: "Review", icon: BookOpen },
  { href: "/characters", label: "Characters", icon: Type },
  { href: "/tone-practice", label: "Tones", icon: Headphones },
  { href: "/progress", label: "Progress", icon: BarChart2 },
  { href: "/memory", label: "Memory", icon: Brain }
] as const;

/** The bottom bar only has room for the daily loop; the rest is reachable from Home and Progress. */
const MOBILE_NAV_ITEMS = NAV_ITEMS.filter((item) =>
  ["/", "/prepare", "/chat", "/plan", "/review", "/progress"].includes(item.href)
);

const CHROME_HIDDEN_PATHS = new Set(["/login", "/offline", "/auth/suite/callback"]);

function NavLink({
  href,
  label,
  icon: Icon,
  active,
  collapsed = false
}: {
  href: string;
  label: string;
  icon: React.ElementType;
  active: boolean;
  collapsed?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
        collapsed && "justify-center px-2"
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed && <span>{label}</span>}
    </Link>
  );
}

export function SidebarNav() {
  const pathname = usePathname();
  if (CHROME_HIDDEN_PATHS.has(pathname)) return null;

  return (
    <aside className="hidden lg:flex flex-col fixed inset-y-0 left-0 w-56 bg-sidebar border-r border-sidebar-border z-30">
      {/* Brand */}
      <div className="flex items-center gap-3 px-4 py-5 border-b border-sidebar-border">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-crimson/90 text-crimson-foreground font-bold text-base shrink-0">
          汉
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-semibold text-sidebar-foreground leading-tight">Learn Chinese</span>
          <span className="text-xs text-sidebar-foreground/50 leading-tight">Mandarin Coach</span>
        </div>
      </div>

      {/* Nav items */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.href}
            href={item.href}
            label={item.label}
            icon={item.icon}
            active={pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`))}
          />
        ))}

        <div className="pt-3 border-t border-sidebar-border/60 mt-3">
          <NavLink
            href="/onboarding"
            label="Settings"
            icon={Settings}
            active={pathname === "/onboarding"}
          />
        </div>
      </nav>

      {/* User section */}
      <div className="px-3 pb-4 border-t border-sidebar-border pt-3">
        <ThemeToggle className="mb-2 w-full justify-start text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-sidebar-foreground focus-visible:ring-offset-sidebar" />
        <AuthControls compact />
      </div>
    </aside>
  );
}

export function MobileNav() {
  const pathname = usePathname();
  if (CHROME_HIDDEN_PATHS.has(pathname)) return null;

  return (
    <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-sidebar border-t border-sidebar-border safe-area-inset-bottom">
      <div className="flex items-center justify-around px-2 py-2">
        {MOBILE_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex flex-col items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors min-w-0",
                active
                  ? "text-sidebar-accent-foreground"
                  : "text-sidebar-foreground/60 hover:text-sidebar-foreground"
              )}
            >
              <Icon
                className={cn(
                  "h-5 w-5 shrink-0",
                  active && "text-crimson"
                )}
              />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function MobileHeader() {
  const { user } = useAuth();
  const pathname = usePathname();
  if (CHROME_HIDDEN_PATHS.has(pathname)) return null;

  return (
    <header className="lg:hidden sticky top-0 z-20 flex items-center justify-between px-4 py-3 bg-background/95 backdrop-blur border-b border-border">
      <Link href="/" className="flex items-center gap-2">
        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-crimson/90 text-crimson-foreground font-bold text-sm">
          汉
        </div>
        <span className="font-semibold text-sm">Learn Chinese</span>
      </Link>
      <div className="flex items-center gap-2">
        <a href={suiteAccountLink("/launchpad")} className="inline-flex min-h-11 items-center px-2 text-xs font-medium underline">Launchpad</a>
        {user ? (
          <span className="hidden sm:block text-xs text-muted-foreground truncate max-w-[140px]">{user.email}</span>
        ) : (
          <Link
            href="/login"
            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <LogIn className="h-3.5 w-3.5" />
            Sign in
          </Link>
        )}
        <ThemeToggle compact />
      </div>
    </header>
  );
}
