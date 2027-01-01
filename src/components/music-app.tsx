"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity, Album, AudioLines, ChevronDown, Clock3, Heart, Home, Library,
  LogOut, Menu, Search, Settings2, ShieldCheck, X,
} from "lucide-react";
import { cx } from "@/lib/utils";
import { AdminView } from "./admin-view";
import { AlbumsView } from "./albums-view";
import { DebugPanel } from "./debug-panel";
import { HistoryView } from "./history-view";
import { HomeView } from "./home-view";
import { LibraryView } from "./library-view";
import { LoginScreen } from "./login-screen";
import { PlayerBar } from "./player-bar";
import { usePlayer } from "./player-provider";
import { ToastRegion } from "./toast-region";

type View = "home" | "library" | "albums" | "favorites" | "history" | "admin";

const navigation: Array<{ id: View; label: string; icon: typeof Home }> = [
  { id: "home", label: "Listen Now", icon: Home },
  { id: "library", label: "Library", icon: Library },
  { id: "albums", label: "Albums", icon: Album },
  { id: "favorites", label: "Favorites", icon: Heart },
  { id: "history", label: "History", icon: Clock3 },
];

export function MusicApp({ previewHint }: { previewHint: boolean }) {
  const player = usePlayer();
  const [view, setView] = useState<View>("home");
  const [query, setQuery] = useState("");
  const [debugOpen, setDebugOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const navigate = (target: View) => {
    setView(target);
    setMobileOpen(false);
    setUserMenu(false);
    mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = /INPUT|TEXTAREA|SELECT/.test(target.tagName) || target.isContentEditable;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault(); searchRef.current?.focus(); return;
      }
      if (event.key === "/" && !typing) {
        event.preventDefault(); searchRef.current?.focus(); return;
      }
      if (event.key.toLowerCase() === "d" && !typing && !event.metaKey && !event.ctrlKey) {
        event.preventDefault(); setDebugOpen((value) => !value); return;
      }
      if (event.code === "Space" && !typing && target.tagName !== "BUTTON") {
        event.preventDefault(); player.togglePlayback(); return;
      }
      if (event.key === "Escape") {
        setMobileOpen(false); setUserMenu(false);
        if (debugOpen) setDebugOpen(false);
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [player.togglePlayback, debugOpen]);

  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) setUserMenu(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  useEffect(() => {
    const main = mainRef.current;
    if (!main || player.status !== "ready") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const update = () => {
      const progress = reduced ? 0 : Math.min(1, main.scrollTop / (window.innerHeight * 0.78));
      main.style.setProperty("--scroll-progress", progress.toFixed(4));
      frame = 0;
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    main.addEventListener("scroll", onScroll, { passive: true });
    update();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) entry.target.classList.add("is-visible");
    }, { root: main, threshold: 0.08 });
    const observeSections = () => main.querySelectorAll(".reveal-section").forEach((section) => observer.observe(section));
    observeSections();
    const mutations = new MutationObserver(observeSections);
    mutations.observe(main, { childList: true, subtree: true });
    return () => {
      main.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect(); mutations.disconnect();
    };
  }, [view, player.status]);

  if (player.status === "checking") {
    return <main className="app-loading"><span className="brand-mark large"><AudioLines size={28} /></span><div className="loading-wordmark">Nameless Music<span>+</span></div><div className="loading-line"><i /></div><p>Preparing your private listening space</p></main>;
  }
  if (player.status === "signed-out") return <LoginScreen previewHint={previewHint} />;

  return (
    <div className="app-shell">
      <div className={cx("mobile-backdrop", mobileOpen && "open")} onClick={() => setMobileOpen(false)} />
      <aside className={cx("sidebar", mobileOpen && "open")}>
        <div className="sidebar-brand"><span className="brand-mark"><AudioLines size={18} /></span><span>Nameless<br />Music<span className="brand-plus">+</span></span><button className="icon-button mobile-close" onClick={() => setMobileOpen(false)}><X size={18} /></button></div>
        <nav className="sidebar-nav">
          <p className="overline">Your space</p>
          {navigation.map((item) => <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => navigate(item.id)}><item.icon size={18} strokeWidth={view === item.id ? 2.2 : 1.8} /><span>{item.label}</span>{item.id === "favorites" && player.favorites.length > 0 && <small>{player.favorites.length}</small>}</button>)}
          {player.user?.role === "admin" && <><p className="overline sidebar-divider">Manage</p><button className={view === "admin" ? "active" : ""} onClick={() => navigate("admin")}><Settings2 size={18} /><span>Admin</span><ShieldCheck size={13} className="nav-trailing" /></button></>}
        </nav>
        <div className="sidebar-bottom">
          <button className={cx("sidebar-stats", debugOpen && "active")} onClick={() => setDebugOpen((value) => !value)}><Activity size={17} /><span><strong>Stats for listeners</strong><small>Live stream diagnostics</small></span><kbd>D</kbd></button>
          <div className="backend-indicator"><i className={player.mode === "modal" ? "modal" : ""} /><span>{player.mode === "modal" ? "Modal backend" : "Local preview"}</span><small>{player.mode === "modal" ? "CONNECTED" : "ADAPTER"}</small></div>
        </div>
      </aside>

      <header className="topbar">
        <button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={20} /></button>
        <div className="global-search"><Search size={17} /><input ref={searchRef} value={query} onChange={(event) => { setQuery(event.target.value); if (!["library", "albums", "favorites"].includes(view)) setView("library"); }} placeholder="Search songs, artists, albums…" aria-label="Search your library" />{query ? <button className="icon-button" onClick={() => setQuery("")} aria-label="Clear search"><X size={15} /></button> : <kbd>⌘ K</kbd>}</div>
        <div className="topbar-actions"><span className="topbar-quality"><i /> {player.tracks.some((track) => track.lossless) ? "Lossless ready" : "High quality"}</span><div className="user-menu-wrap" ref={userMenuRef}><button className="user-button" onClick={() => setUserMenu((value) => !value)}><span>{player.user?.username.slice(0, 1).toUpperCase()}</span><div><strong>{player.user?.username}</strong><small>{player.user?.role === "admin" ? "Owner" : "Guest listener"}</small></div><ChevronDown size={14} /></button><div className={cx("user-dropdown", userMenu && "open")}><div><strong>{player.user?.username}</strong><span>{player.user?.role === "admin" ? "Full library access" : "Guest listening access"}</span></div>{player.user?.role === "admin" && <button onClick={() => navigate("admin")}><Settings2 size={15} /> Admin settings</button>}<button onClick={() => void player.logout()}><LogOut size={15} /> Sign out</button></div></div></div>
      </header>

      <main className="main-scroll" ref={mainRef}>
        {view === "home" && <HomeView onBrowse={() => navigate("library")} />}
        {view === "library" && <LibraryView query={query} onClearQuery={() => setQuery("")} />}
        {view === "favorites" && <LibraryView query={query} onClearQuery={() => setQuery("")} scope="favorites" />}
        {view === "albums" && <AlbumsView query={query} />}
        {view === "history" && <HistoryView />}
        {view === "admin" && player.user?.role === "admin" && <AdminView />}
      </main>

      <PlayerBar onOpenDebug={() => setDebugOpen((value) => !value)} debugOpen={debugOpen} />
      <DebugPanel open={debugOpen} onClose={() => setDebugOpen(false)} />
      <ToastRegion />
    </div>
  );
}
