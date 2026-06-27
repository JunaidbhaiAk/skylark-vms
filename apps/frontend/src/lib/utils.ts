/// <reference types="vite/client" />
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getApiBaseUrl(): string {
  return import.meta.env.VITE_API_URL ?? "http://localhost:3030";
}

export function getWsUrl(accessToken: string): string {
  const api = getApiBaseUrl();
  const base = api.replace(/^http/, "ws");
  return `${base}/ws?token=${encodeURIComponent(accessToken)}`;
}

export function formatRelativeTime(date: Date | string | number): string {
  const d = new Date(date);
  const diff = Date.now() - d.getTime();
  const secs = Math.floor(diff / 1000);
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function formatConfidence(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function truncateUrl(url: string, maxLength = 40): string {
  return url.length > maxLength ? `${url.slice(0, maxLength)}…` : url;
}

export function formatDateShort(date: Date | string | number): string {
  return new Date(date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatDay(date: Date | string | number): string {
  const d = new Date(date);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return "Today";
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}
