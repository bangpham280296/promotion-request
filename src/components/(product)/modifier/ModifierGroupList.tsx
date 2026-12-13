"use client";

import { useState, useMemo } from "react";
import Input from "@/components/form/input/InputField";
import Select from "@/components/form/Select";
import Badge from "@/components/ui/badge/Badge";
import Button from "@/components/ui/button/Button";
import { Pencil, Trash2 } from "lucide-react";
import type { ModifierGroupSummary } from "@/types/modifier";

type Props = {
  groups: ModifierGroupSummary[];
  selectedGroup: ModifierGroupSummary | null;
  onSelectGroup: (group: ModifierGroupSummary) => void;
  onOpenCreate: () => void;
  onOpenEdit: (group: ModifierGroupSummary) => void;
  onDeleteGroup: (id: number) => void;
  loading: boolean;
};

const STATUS_FILTERS = [
  { value: "all", label: "All Status" },
  { value: "1", label: "Active" },
  { value: "0", label: "Inactive" },
];

/** Dynamically extract trailing parenthesized channel/scope tag (e.g. "Instore", "ECOM", "Phu Quoc") */
function extractGroupChannel(groupName: string): string | null {
  const match = groupName.match(/\(([^()]+)\)\s*$/);
  return match ? match[1].trim() : null;
}

export default function ModifierGroupList({
  groups,
  selectedGroup,
  onSelectGroup,
  onOpenCreate,
  onOpenEdit,
  onDeleteGroup,
  loading,
}: Props) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [channelFilter, setChannelFilter] = useState<string>("all");
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);

  const availableChannels = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of groups) {
      const ch = extractGroupChannel(g.group_name);
      if (ch) {
        counts.set(ch, (counts.get(ch) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [groups]);

  const filteredGroups = useMemo(() => {
    return groups.filter((g) => {
      const matchSearch =
        search.trim() === "" ||
        g.group_name.toLowerCase().includes(search.toLowerCase()) ||
        (g.description && g.description.toLowerCase().includes(search.toLowerCase()));

      const matchStatus =
        statusFilter === "all" || String(g.status) === statusFilter;

      const ch = extractGroupChannel(g.group_name);
      const matchChannel =
        channelFilter === "all" || (ch !== null && ch.toLowerCase() === channelFilter.toLowerCase());

      return matchSearch && matchStatus && matchChannel;
    });
  }, [groups, search, statusFilter, channelFilter]);

  return (
    <div className="flex flex-col h-full rounded-2xl border border-gray-200 bg-white dark:border-white/[0.08] dark:bg-gray-900 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-gray-200 dark:border-white/[0.08] space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-gray-800 dark:text-white/90 text-sm">
              Modifier Groups
            </h3>
            <p className="text-xs text-gray-400">
              {groups.length} {groups.length === 1 ? "group" : "groups"} configured
            </p>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="flex-1 min-w-0">
            <Input
              type="text"
              placeholder="Search groups..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-10 text-xs"
            />
          </div>
          <div className="w-full sm:w-[125px] shrink-0">
            <Select
              options={STATUS_FILTERS}
              defaultValue="all"
              onChange={(val) => setStatusFilter(val)}
              className="[&>button]:h-10 [&>button]:py-2 [&>button]:text-xs"
            />
          </div>
        </div>

        {/* Dynamic Group / Channel Filter Chips (auto-derived from group names, zero hard-coding) */}
        {availableChannels.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by group channel">
            <button
              type="button"
              onClick={() => setChannelFilter("all")}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                channelFilter === "all"
                  ? "bg-brand-500 text-white shadow-xs"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-white/[0.06] dark:text-gray-300 dark:hover:bg-white/[0.1]"
              }`}
            >
              <span>All</span>
              <span className="opacity-75">({groups.length})</span>
            </button>
            {availableChannels.map((ch) => {
              const isActive = channelFilter.toLowerCase() === ch.name.toLowerCase();
              return (
                <button
                  key={ch.name}
                  type="button"
                  onClick={() => setChannelFilter(isActive ? "all" : ch.name)}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? "bg-brand-500 text-white shadow-xs"
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-white/[0.06] dark:text-gray-300 dark:hover:bg-white/[0.1]"
                  }`}
                >
                  <span>{ch.name}</span>
                  <span className="opacity-75">({ch.count})</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* List content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[calc(100vh-280px)]">
        {loading && groups.length === 0 ? (
          <div className="space-y-2 animate-pulse">
            {[...Array(5)].map((_, i) => (
              <div
                key={i}
                className="rounded-xl border border-gray-100 dark:border-white/[0.05] p-3.5 space-y-2 bg-gray-50/50 dark:bg-white/[0.01]"
              >
                <div className="flex items-center justify-between">
                  <div className="h-4 w-32 rounded bg-gray-200 dark:bg-gray-700/60" />
                  <div className="h-5 w-14 rounded-full bg-gray-200 dark:bg-gray-700/60" />
                </div>
                <div className="h-3 w-44 rounded bg-gray-100 dark:bg-gray-800" />
                <div className="flex items-center gap-3 pt-1">
                  <div className="h-3 w-16 rounded bg-gray-100 dark:bg-gray-800" />
                  <div className="h-3 w-16 rounded bg-gray-100 dark:bg-gray-800" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredGroups.length === 0 ? (

          <div className="py-12 text-center text-xs text-gray-400">
            {search || statusFilter !== "all" || channelFilter !== "all"
              ? "No modifier groups match your filter."
              : "No modifier groups yet. Click 'New Group' to start."}
          </div>
        ) : (
          filteredGroups.map((g) => {
            const isSelected = selectedGroup?.id === g.id;
            const isConfirmingDelete = deleteConfirmId === g.id;

            return (
              <div
                key={g.id}
                onClick={() => onSelectGroup(g)}
                className={`group relative cursor-pointer rounded-xl border p-3.5 transition-all ${
                  isSelected
                    ? "border-brand-500 bg-brand-50/40 dark:border-brand-500/80 dark:bg-brand-500/10 shadow-sm"
                    : "border-gray-100 bg-gray-50/50 hover:border-gray-300 hover:bg-gray-100/60 dark:border-white/[0.05] dark:bg-white/[0.02] dark:hover:border-white/[0.1] dark:hover:bg-white/[0.04]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <h4
                      className={`text-sm font-semibold leading-snug line-clamp-2 ${
                        isSelected
                          ? "text-brand-700 dark:text-brand-300"
                          : "text-gray-800 dark:text-white/90"
                      }`}
                    >
                      {g.group_name}
                    </h4>

                    {g.description && (
                      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 line-clamp-1">
                        {g.description}
                      </p>
                    )}

                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-gray-400">
                      <Badge
                        size="sm"
                        color={g.status === 1 ? "success" : "light"}
                      >
                        {g.status === 1 ? "Active" : "Inactive"}
                      </Badge>
                      <span className="whitespace-nowrap rounded bg-gray-200/60 px-1.5 py-0.5 font-medium dark:bg-white/[0.06] text-gray-600 dark:text-gray-300">
                        {g.base_item_count} {g.base_item_count === 1 ? "Base Item" : "Base Items"}
                      </span>
                      <span className="whitespace-nowrap rounded bg-gray-200/60 px-1.5 py-0.5 font-medium dark:bg-white/[0.06] text-gray-600 dark:text-gray-300">
                        {g.target_item_count} Trade-Up
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      title="Edit group"
                      aria-label="Edit group"
                      onClick={() => onOpenEdit(g)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-500 hover:bg-gray-200 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-white/[0.1] dark:hover:text-white transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>

                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-1 bg-white dark:bg-gray-800 p-1 rounded shadow-lg border border-error-200 z-10">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteGroup(g.id);
                            setDeleteConfirmId(null);
                          }}
                          className="px-1.5 py-0.5 text-[10px] font-semibold text-white bg-error-500 rounded hover:bg-error-600"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmId(null)}
                          className="px-1.5 py-0.5 text-[10px] text-gray-500 hover:text-gray-700"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        title="Delete group"
                        aria-label="Delete group"
                        onClick={() => setDeleteConfirmId(g.id)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-500 hover:bg-error-50 hover:text-error-500 dark:text-gray-400 dark:hover:bg-error-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
