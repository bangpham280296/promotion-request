// The Excel import/export itself lives in src/lib/import/request (pure, tested) and
// src/components/form/form-request/import/ImportWizard.tsx. This file keeps the shared
// Row type used by the request table.
import type { DiscountMetadata } from "@/types/discount-metadata";

export type Row = {
    no: number;
    itemcode: string;
    itemname: string;
    description: string;        // DB format: "code|name + ..."
    _descriptionFull?: string;  // UI-only: "code|name|price + ..." (không gửi lên DB)
    servicetype: string;
    discount: string | null;
    price: number | null;
    startdate: string;
    enddate: string;
    notes: string;
    itemtype: string;           // 'item' | 'combo' | 'discount'
    metadata?: DiscountMetadata | null; // Discount only — Voucherify campaign metadata
};
