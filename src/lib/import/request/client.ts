"use client";
/**
 * Browser-side glue for the request import: loads master data from Supabase and
 * triggers file downloads. Everything with logic lives in the pure modules next to it.
 */
import { supabase } from "@/lib/supabase/supabaseClient";
import type { MasterItem } from "./types";
import { buildWorkbook, rowsToRaw } from "./workbook";

const PAGE = 1000;

/** Every item of the `items` master (paged: PostgREST caps a response at 1000 rows). */
export async function fetchMasterItems(): Promise<MasterItem[]> {
    const out: MasterItem[] = [];
    for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
            .from("items")
            .select("itemcode, itemname, price, status")
            .order("itemcode", { ascending: true })
            .range(from, from + PAGE - 1);
        if (error) throw new Error(error.message);
        for (const r of (data ?? []) as { itemcode: unknown; itemname: unknown; price: unknown; status: unknown }[]) {
            if (!r.itemcode) continue;
            out.push({
                code: String(r.itemcode).trim(),
                name: String(r.itemname ?? "").trim(),
                price: Number(r.price ?? 0),
                active: r.status === 1,
            });
        }
        if (!data || data.length < PAGE) break;
    }
    return out;
}

export async function fetchServiceTypeNames(): Promise<string[]> {
    const { data, error } = await supabase.from("servicetype").select("name").eq("active", true).order("id");
    if (error) throw new Error(error.message);
    return ((data ?? []) as { name: unknown }[]).map((r) => String(r.name));
}

export function downloadBuffer(buffer: ArrayBuffer, filename: string): void {
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Blank template, always built from today's master data. */
export async function downloadRequestTemplate(): Promise<void> {
    const [master, serviceTypes] = await Promise.all([fetchMasterItems(), fetchServiceTypeNames()]);
    downloadBuffer(await buildWorkbook({ master, serviceTypes }), "request-detail-template.xlsx");
}

/** The current table in the import layout: edit in Excel, import again. */
export async function downloadRowsInImportFormat(rows: Parameters<typeof rowsToRaw>[0]): Promise<void> {
    const [master, serviceTypes] = await Promise.all([fetchMasterItems(), fetchServiceTypeNames()]);
    const { lines, comps } = rowsToRaw(rows);
    downloadBuffer(await buildWorkbook({ lines, comps, master, serviceTypes }), "request-detail-export.xlsx");
}
