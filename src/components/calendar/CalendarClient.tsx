"use client";

import dynamic from "next/dynamic";

const Calendar = dynamic(() => import("@/components/calendar/Calendar"), {
  ssr: false,
  loading: () => (
    <div className="space-y-4 animate-pulse">
      <div className="h-[74px] rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900" />
      <div className="h-[620px] rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 p-6">
        <div className="h-8 w-48 rounded bg-gray-200 dark:bg-gray-800 mb-6" />
        <div className="grid grid-cols-7 gap-3">
          {Array.from({ length: 35 }).map((_, i) => (
            <div key={i} className="h-20 rounded-lg bg-gray-100 dark:bg-gray-800/60" />
          ))}
        </div>
      </div>
    </div>
  ),
});

export default function CalendarClient() {
  return <Calendar />;
}
