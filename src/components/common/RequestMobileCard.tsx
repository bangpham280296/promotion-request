"use client";

import React from "react";
import Badge from "@/components/ui/badge/Badge";
import { statusLabel } from "@/lib/utils/statusLabel";
import { startBadge, endBadge } from "@/lib/utils/requestDateBadge";

type BadgeColor = "success" | "warning" | "error" | "info";

export function requestStatusColor(name: string): BadgeColor {
  const n = name.toLowerCase();
  if (n === "approved" || n === "actived" || n === "active") return "success";
  if (n === "rejected" || n === "inactive") return "error";
  if (n === "pending") return "warning";
  return "info";
}

/** Fields the card reads; Dashboard and My Requests rows both have them. */
export interface RequestCardData {
  requestcode?: string | null;
  promotionname?: string | null;
  startdate?: string | null;
  enddate?: string | null;
  stt?: { name?: string | null } | null;
  employees?: { fullname?: string | null } | null;
  department?: { deptname?: string | null } | null;
}

interface RequestMobileCardProps {
  req: RequestCardData;
  /** Number of detail rows; null hides the count. */
  itemCount: number | null;
  /** When given, the whole card is a button that opens the request. */
  onOpen?: () => void;
}

/** One request shown as a card on phones (Dashboard and My Requests, below 1024px). */
export default function RequestMobileCard({ req, itemCount, onOpen }: RequestMobileCardProps) {
  const start = startBadge(req);
  const end = endBadge(req);

  const body = (
    <>
      <span className="flex items-start justify-between gap-3">
        <span className="font-mono text-theme-sm font-medium text-gray-800 dark:text-white/90">
          {req.requestcode}
        </span>
        {req.stt?.name && (
          <Badge color={requestStatusColor(req.stt.name)} size="sm">
            {statusLabel(req.stt.name)}
          </Badge>
        )}
      </span>
      <span className="mt-1.5 block text-theme-sm text-gray-700 dark:text-gray-300">{req.promotionname}</span>
      <span className="mt-1 block text-theme-xs text-gray-500 dark:text-gray-400">
        {req.employees?.fullname}
        {req.department?.deptname ? ` · ${req.department.deptname}` : ""}
      </span>
      <span className="mt-2 block text-theme-xs text-gray-500 dark:text-gray-400">
        {req.startdate} → {req.enddate}
        {itemCount !== null ? ` · ${itemCount} item${itemCount !== 1 ? "s" : ""}` : ""}
      </span>
      <span className="mt-2 flex flex-wrap gap-1.5">
        <Badge color={start.color} size="sm">{start.label}</Badge>
        <Badge color={end.color} size="sm">{end.label}</Badge>
      </span>
    </>
  );

  const shell =
    "block w-full rounded-xl border border-gray-200 bg-white p-4 text-left dark:border-white/[0.05] dark:bg-white/[0.03]";

  if (!onOpen) return <div className={shell}>{body}</div>;

  return (
    <button
      type="button"
      onClick={onOpen}
      className={`${shell} cursor-pointer transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:hover:bg-white/[0.05]`}
    >
      {body}
    </button>
  );
}

/** Placeholder cards while the list loads. */
export function RequestMobileCardSkeleton({ count = 4 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <li key={i} aria-hidden="true" className="animate-pulse rounded-xl border border-gray-200 p-4 dark:border-white/[0.05]">
          <div className="h-4 w-32 rounded bg-gray-200 dark:bg-gray-700/60" />
          <div className="mt-3 h-4 w-full rounded bg-gray-100 dark:bg-gray-800" />
          <div className="mt-2 h-3 w-40 rounded bg-gray-100 dark:bg-gray-800" />
        </li>
      ))}
    </>
  );
}
