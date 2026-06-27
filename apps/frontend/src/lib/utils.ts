import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getApiBaseUrl(): string {
  return import.meta.env.VITE_API_URL ?? "http://localhost:3030";
}

export function getWsUrl(): string {
  const api = getApiBaseUrl();
  return api.replace(/^http/, "ws");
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
