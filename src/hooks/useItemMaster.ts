"use client";

import useSWR from "swr";
import { fetchMasterItems, fetchServiceTypeNames } from "@/lib/import/request/client";

/**
 * Item master + service types for the Excel import.
 * Loaded only while `enabled` (the import dialog is open), cached by SWR.
 * `reload` forces a fresh read so the dialog never validates against stale data.
 */
export function useItemMaster(enabled: boolean) {
    const master = useSWR(enabled ? "import:item-master" : null, fetchMasterItems, {
        revalidateOnFocus: false,
        revalidateIfStale: true,
        dedupingInterval: 60_000,
    });
    const service = useSWR(enabled ? "import:service-types" : null, fetchServiceTypeNames, {
        revalidateOnFocus: false,
        dedupingInterval: 60_000,
    });
    return {
        master: master.data,
        serviceTypes: service.data,
        loading: enabled && (master.isLoading || service.isLoading),
        error: (master.error as Error | undefined) ?? (service.error as Error | undefined),
        reload: () => Promise.all([master.mutate(), service.mutate()]),
    };
}
