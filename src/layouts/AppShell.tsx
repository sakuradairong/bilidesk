import { FormEvent, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Clock, Compass, History, Search, Settings, Sparkles, Star, X } from "lucide-react";
import { WindowTitleBar } from "@/components/WindowTitleBar";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { mediaSrc } from "@/media";
import { routeSource } from "@/lib/watch";
import { cn } from "@/lib/utils";
import { isHotkeyIgnored } from "@/lib/hotkeys";
import { useAuthStore } from "@/stores/auth";

const nav = [
  { to: "/", label: "首页", icon: Compass, end: true },
  { to: "/featured", label: "精选", icon: Sparkles },
  { to: "/favorites", label: "收藏", icon: Star },
  { to: "/watchlater", label: "稍后再看", icon: Clock },
  { to: "/history", label: "历史", icon: History },
];

export function AppShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const [query, setQuery] = useState("");
  const profile = useAuthStore((s) => s.profile);
  const setLoginOpen = useAuthStore((s) => s.setLoginOpen);
  const logout = useAuthStore((s) => s.logout);
  const refresh = useAuthStore((s) => s.refresh);

  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const search = searchRef.current;
      if (!search || event.defaultPrevented || event.isComposing) return;
      const focusShortcut = (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k";
      const slashShortcut = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !isHotkeyIgnored(event.target);
      // Ctrl/Cmd+K is an explicit focus command; bare "/" must remain text in editors.
      if (!search.closest('[inert]') && !document.querySelector('[role="dialog"], [role="alertdialog"]') && (focusShortcut || slashShortcut)) {
        event.preventDefault();
        search.focus();
      } else if (event.key === "Escape" && document.activeElement === search) {
        setQuery("");
        search.blur();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function onSearch(event: FormEvent) {
    event.preventDefault();
    const q = query.trim();
    if (!q) return;
    navigate(`/search?q=${encodeURIComponent(q)}`);
  }

  return (
    <div className="app-shell">
      <WindowTitleBar>
        <nav className="app-shell-nav" aria-label="主导航">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              aria-label={item.label}
              className={({ isActive }) => cn("app-shell-nav-item", isActive && "is-active")}
            >
              <item.icon aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <form className="app-search" onSubmit={onSearch}>
          <Search aria-hidden="true" />
          <Input
            ref={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索视频…"
            aria-label="搜索视频"
          />
          {query ? (
            <button type="button" aria-label="清空搜索" onClick={() => setQuery("")}>
              <X aria-hidden="true" />
            </button>
          ) : null}
        </form>
        {profile ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="app-profile-button" aria-label={profile.name}>
                <Avatar className="size-7">
                  <AvatarImage src={mediaSrc(profile.face)} alt="" />
                  <AvatarFallback>{profile.name.slice(0, 1)}</AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => navigate(`/space/${profile.mid}`, { state: { from: routeSource(location) } })}>
                我的空间
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void logout()}>退出登录</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Button className="app-login-button" onClick={() => setLoginOpen(true)}>登录</Button>
        )}
        <NavLink to="/settings" aria-label="设置" className={({ isActive }) => cn("app-settings-link", isActive && "is-active")}>
          <Settings aria-hidden="true" />
        </NavLink>
      </WindowTitleBar>
      <main className="app-shell-content">
        <div className="app-content-frame">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
