"use client";
import { useEffect, useRef } from "react";

interface Button {
  show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void;
}
export interface WebApp {
  initData: string;
  initDataUnsafe: { user?: { username?: string; allows_write_to_pm?: boolean } };
  colorScheme: "light" | "dark";
  viewportStableHeight: number;
  safeAreaInset?: { top: number; bottom: number };
  contentSafeAreaInset?: { top: number; bottom: number };
  ready(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  expand(): void;
  isVersionAtLeast(v: string): boolean;
  onEvent(e: string, cb: () => void): void;
  offEvent(e: string, cb: () => void): void;
  requestWriteAccess?(cb?: (ok: boolean) => void): void;
  MainButton: Button & { setParams(p: { text?: string; is_active?: boolean; is_visible?: boolean; color?: string; text_color?: string }): void; showProgress(): void; hideProgress(): void };
  BackButton: Button;
  HapticFeedback: { impactOccurred(s: "light" | "medium"): void; notificationOccurred(s: "success" | "error"): void };
}

export const tg = (): WebApp | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { Telegram?: { WebApp: WebApp } }).Telegram?.WebApp;

export const haptic = {
  tap: () => tg()?.HapticFeedback.impactOccurred("light"),
  ok: () => tg()?.HapticFeedback.notificationOccurred("success"),
  error: () => tg()?.HapticFeedback.notificationOccurred("error"),
};

export async function api<T>(path: string, body?: unknown, post = body !== undefined): Promise<T> {
  const initData = tg()?.initData ||
    (process.env.NODE_ENV === "development" ? process.env.NEXT_PUBLIC_DEV_INIT_DATA : "") || "";
  const res = await fetch(path, {
    method: post ? "POST" : "GET",
    headers: { authorization: `tma ${initData}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Ошибка сети");
  return data as T;
}

/** Тема, expand, высота и safe area. */
export function useTelegramViewport() {
  useEffect(() => {
    const app = tg();
    if (!app) return;
    const sync = () => {
      const root = document.documentElement;
      root.dataset.scheme = app.colorScheme;
      const bg = app.colorScheme === "dark" ? "#0f0e1f" : "#f4f4fb";
      if (app.isVersionAtLeast("6.9")) { app.setHeaderColor?.(bg); app.setBackgroundColor?.(bg); }
      root.style.setProperty("--app-height", app.viewportStableHeight ? `${app.viewportStableHeight}px` : "100dvh");
      const top = (app.safeAreaInset?.top ?? 0) + (app.contentSafeAreaInset?.top ?? 0);
      const bottom = (app.safeAreaInset?.bottom ?? 0) + (app.contentSafeAreaInset?.bottom ?? 0);
      root.style.setProperty("--safe-top", `${top}px`);
      root.style.setProperty("--safe-bottom", `${bottom}px`);
    };
    app.ready();
    app.expand();
    sync();
    const events = ["themeChanged", "viewportChanged", "safeAreaChanged", "contentSafeAreaChanged"];
    events.forEach((e) => app.onEvent(e, sync));
    return () => events.forEach((e) => app.offEvent(e, sync));
  }, []);
}

export function useMainButton(text: string | null, onClick: () => void, busy = false) {
  const handler = useRef(onClick);
  handler.current = onClick;
  useEffect(() => {
    const button = tg()?.MainButton;
    if (!button || text === null) return;
    const cb = () => { haptic.tap(); handler.current(); };
    button.setParams({ text, is_visible: true, is_active: !busy, color: "#7b5cff", text_color: "#ffffff" });
    if (busy) button.showProgress(); else button.hideProgress();
    button.onClick(cb);
    return () => { button.offClick(cb); button.setParams({ is_visible: false }); };
  }, [text, busy]);
}

export function useBackButton(onClick: (() => void) | null) {
  const handler = useRef(onClick);
  handler.current = onClick;
  const visible = onClick !== null;
  useEffect(() => {
    const button = tg()?.BackButton;
    if (!button || !visible) return;
    const cb = () => { haptic.tap(); handler.current?.(); };
    button.onClick(cb);
    button.show();
    return () => { button.offClick(cb); button.hide(); };
  }, [visible]);
}
