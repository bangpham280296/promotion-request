/**
 * Request-detail Excel import: shared types.
 *
 * Pure TypeScript (no React / Supabase) so the whole pipeline is unit-testable:
 *   tests/requestImport.test.mts
 */
import type { DiscountMetadata } from "../../../types/discount-metadata.ts";

/** One cell grid of a worksheet, already converted to plain values. */
export type RawSheet = { name: string; rows: unknown[][] };

/** A line of the request (Item / Combo / Discount) exactly as typed, all text. */
export type RawLine = {
    id: string;
    srcRow: number; // 1-based Excel row (for messages)
    type: string;
    code: string;
    name: string;
    price: string;
    service: string;
    discount: string;
    start: string;
    end: string;
    notes: string;
};

/** One component of a combo. Same `group` = alternatives (OR). */
export type RawComp = {
    id: string;
    srcRow: number;
    /** id of the combo line this component sits under ("" = not under any combo). */
    parentId: string;
    /** Code of that combo as written in the file (only used in messages). */
    comboCode: string;
    group: string;
    itemCode: string;
    qty: string;
};

export type ParsedFile = {
    lines: RawLine[];
    comps: RawComp[];
    /** true when the old "Description" column (code|name|price + … OR …) was found. */
    legacy: boolean;
    /** Problems found before validation (missing sheet / column …). */
    fileIssues: Issue[];
    sheetNames: { lines: string | null; comps: string | null };
};

export type Severity = "error" | "warning";

export type IssueTarget =
    | { kind: "file" }
    | { kind: "line"; id: string; field?: keyof RawLine }
    | { kind: "comp"; id: string; field?: keyof RawComp };

export type Issue = {
    severity: Severity;
    code: string;
    message: string;
    target: IssueTarget;
    /** Where it is in the user's file, for the error report. */
    sheet?: string;
    row?: number;
};

export type MasterItem = { code: string; name: string; price: number; active: boolean };

/** Same shape as `Row` in requestDetailExcel.ts (kept structural to stay UI-free). */
export type ImportedRow = {
    no: number;
    itemcode: string;
    itemname: string;
    description: string;
    _descriptionFull?: string;
    servicetype: string;
    discount: string | null;
    price: number | null;
    startdate: string;
    enddate: string;
    notes: string;
    itemtype: string;
    metadata?: DiscountMetadata | null;
};

export type ResolvedComp = {
    comp: RawComp;
    group: number;
    qty: number;
    item: { code: string; name: string; unitPrice: number; source: "file" | "table" | "master" } | null;
};

export type PlanLine = {
    line: RawLine;
    itemtype: "item" | "combo" | "discount" | null;
    comps: ResolvedComp[];
    row: ImportedRow | null;
    issues: Issue[];
    /** Highest price a combo may have (null when not a combo or components unresolved). */
    componentTotal: number | null;
    /** Components counted for the 10-component limit (OR alternatives count once). */
    componentQty: number | null;
};

export type ImportPlan = {
    lines: PlanLine[];
    orphanComps: RawComp[];
    issues: Issue[]; // every issue, incl. file level
    errorCount: number;
    warningCount: number;
    canImport: boolean;
    rows: ImportedRow[]; // only meaningful when canImport
    stats: { items: number; combos: number; discounts: number; components: number; totalPrice: number };
};

export type PlanOptions = {
    master: MasterItem[];
    /** Rows already in the request table (for duplicate + component lookup). */
    existingRows?: { itemcode: string; itemtype: string; itemname?: string; price?: number | null }[];
    /** Active service type names; omit to skip service type validation. */
    serviceTypes?: string[];
    /** Row numbers continue from here. */
    startNo?: number;
};
