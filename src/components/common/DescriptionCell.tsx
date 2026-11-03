"use client";

import React from "react";
import { parseComboGroups } from "@/lib/utils/comboParser";

export default function DescriptionCell({ value }: { value: string | null | undefined }) {
    if (!value || !value.includes("|")) return <span>{value ?? "-"}</span>;

    const groups = parseComboGroups(value);
    if (groups.length === 0) return <span>{value}</span>;

    return (
        <div className="flex flex-col gap-1">
            {groups.map((group, gi) => (
                <div key={gi} className="flex flex-col">
                    {group.items.map((item, ai) => {
                        const display = item.code && item.name
                            ? `${item.code} - ${item.name}${item.qty ? ` (${item.qty})` : ""}`
                            : item.name;

                        return (
                            <span key={ai} className="whitespace-nowrap text-theme-sm">
                                {ai === 0 ? (
                                    `• ${display}`
                                ) : (
                                    <>
                                        <span className="inline-block mx-1 text-[10px] font-bold text-brand-500">
                                            OR
                                        </span>
                                        {display}
                                    </>
                                )}
                            </span>
                        );
                    })}
                </div>
            ))}
        </div>
    );
}

