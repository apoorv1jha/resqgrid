"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { signOut } from "next-auth/react";
import { LogOut, Contrast, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
export function Logout() {
  return (
    <Button variant="ghost" onClick={() => signOut({ callbackUrl: "/login" })}>
      <LogOut size={17} /> Sign out
    </Button>
  );
}
function subscribeTheme(callback: () => void) {
  window.addEventListener("floodops-theme", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("floodops-theme", callback);
    window.removeEventListener("storage", callback);
  };
}
export function ThemeToggle() {
  const dark = useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle color theme"
      aria-pressed={dark}
      onClick={() => {
        document.documentElement.classList.toggle("dark", !dark);
        localStorage.setItem("floodops-theme", dark ? "light" : "dark");
        window.dispatchEvent(new Event("floodops-theme"));
      }}
    >
      <Contrast size={19} aria-hidden="true" />
    </Button>
  );
}
export function WorkspaceLink({
  href,
  exact,
  children,
}: {
  href: string;
  exact?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const active =
    pathname === href || (!exact && pathname.startsWith(`${href}/`));
  return (
    <Link
      className="nav-item"
      href={href}
      aria-current={active ? "page" : undefined}
      onClick={() =>
        window.dispatchEvent(new Event("workspace-navigation-close"))
      }
    >
      {children}
    </Link>
  );
}

export function ScrollHeader({ children }: { children: React.ReactNode }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    function update() {
      setScrolled(window.scrollY > 8);
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  return (
    <header className="topbar" data-scrolled={scrolled || undefined}>
      {children}
    </header>
  );
}

export function MobileMenu() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    function close() {
      setOpen(false);
      document.body.classList.remove("navigation-open");
    }
    function onEscape(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    window.addEventListener("workspace-navigation-close", close);
    window.addEventListener("keydown", onEscape);
    return () => {
      window.removeEventListener("workspace-navigation-close", close);
      window.removeEventListener("keydown", onEscape);
      document.body.classList.remove("navigation-open");
    };
  }, []);
  return (
    <Button
      className="mobile-menu"
      variant="ghost"
      size="icon"
      aria-label="Toggle navigation"
      aria-expanded={open}
      aria-controls="workspace-navigation"
      onClick={() => {
        setOpen(!open);
        document.body.classList.toggle("navigation-open", !open);
      }}
    >
      {open ? <X /> : <Menu />}
    </Button>
  );
}
