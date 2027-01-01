"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

interface ToastItem { id: number; message: string; tone: "success" | "error" | "info"; leaving?: boolean }
let sequence = 0;

export function toast(message: string, tone: ToastItem["tone"] = "success") {
  window.dispatchEvent(new CustomEvent("nameless-toast", { detail: { id: ++sequence, message, tone } }));
}

export function ToastRegion() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    const dismiss = (id: number) => {
      setItems((current) => current.map((item) => item.id === id ? { ...item, leaving: true } : item));
      setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 260);
    };
    const listener = (event: Event) => {
      const item = (event as CustomEvent<ToastItem>).detail;
      setItems((current) => [...current.slice(-3), item]);
      setTimeout(() => dismiss(item.id), 3800);
    };
    window.addEventListener("nameless-toast", listener);
    return () => window.removeEventListener("nameless-toast", listener);
  }, []);
  return (
    <div className="toast-region" aria-live="polite">
      {items.map((item) => (
        <div className={`toast ${item.tone} ${item.leaving ? "leaving" : ""}`} key={item.id}>
          {item.tone === "success" ? <CheckCircle2 size={18} /> : item.tone === "error" ? <AlertCircle size={18} /> : <Info size={18} />}
          <span>{item.message}</span>
          <button className="icon-button" onClick={() => setItems((current) => current.filter((entry) => entry.id !== item.id))} aria-label="Dismiss"><X size={14} /></button>
        </div>
      ))}
    </div>
  );
}
