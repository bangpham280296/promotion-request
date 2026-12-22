/** Cell-level normalizers. Every function is total: bad input -> a result, never a throw. */

/** NFC (Vietnamese text typed on different IMEs differs in NFC/NFD), NBSP -> space, trimmed. */
export function normText(v: unknown): string {
    if (v === null || v === undefined) return "";
    let s: string;
    if (typeof v === "number") s = Number.isFinite(v) ? String(v) : "";
    else if (typeof v === "boolean") s = v ? "true" : "false";
    else if (v instanceof Date) s = isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
    else s = String(v);
    return s.normalize("NFC").replace(/[\u00A0\u2007\u202F\u200B\uFEFF]/g, " ").replace(/\s+/g, " ").trim();
}

/** Item/combo codes: text, no inner spaces issues, "100001.0" (float artefact) -> "100001". */
export function normCode(v: unknown): string {
    const s = normText(v);
    if (/^\d+\.0+$/.test(s)) return s.replace(/\.0+$/, "");
    return s;
}

/** Header key: lowercase, no accents, only letters+digits. "Mã món" -> "mamon". */
export function headerKey(v: unknown): string {
    return normText(v)
        .toLowerCase()
        .replace(/đ/g, "d")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]/g, "");
}

/** Case-insensitive lookup key for codes. */
export const codeKey = (s: string): string => s.trim().toUpperCase();

export type Parsed<T> = { ok: true; value: T } | { ok: false };

/** "" -> ok(null). Accepts 55000, 55.000, 55,000, "55 000đ", "55000 VND". */
export function parseMoney(s: string): Parsed<number | null> {
    const t = normText(s).toLowerCase().replace(/(vnd|vnđ|đ|₫|d)$/i, "").replace(/\s/g, "");
    if (t === "") return { ok: true, value: null };
    let n: number;
    if (/^\d{1,3}([.,]\d{3})+$/.test(t)) n = Number(t.replace(/[.,]/g, ""));
    else if (/^\d+([.,]\d+)?$/.test(t)) n = Number(t.replace(",", "."));
    else return { ok: false };
    if (!Number.isFinite(n) || n < 0) return { ok: false };
    return { ok: true, value: n };
}

/** Whole number >= 0 from "2", "2.0", " 2 ". */
export function parseIntStrict(s: string): Parsed<number> {
    const t = normText(s).replace(/\.0+$/, "");
    if (!/^\d+$/.test(t)) return { ok: false };
    const n = Number(t);
    return Number.isSafeInteger(n) ? { ok: true, value: n } : { ok: false };
}

const validYMD = (y: number, m: number, d: number): boolean => {
    if (m < 1 || m > 12 || d < 1 || y < 2000 || y > 2100) return false;
    const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return d <= dim;
};
const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/**
 * "" -> ok(""). Day always comes first (Vietnam): 03/04/2025 = 3 April.
 * Accepts dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy, dd/mm/yy, yyyy-mm-dd.
 */
export function parseDate(s: string): Parsed<string> {
    const t = normText(s);
    if (t === "") return { ok: true, value: "" };
    let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
    if (m) {
        const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
        return validYMD(y, mo, d) ? { ok: true, value: ymd(y, mo, d) } : { ok: false };
    }
    m = t.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})$/);
    if (m) {
        const d = Number(m[1]);
        const mo = Number(m[2]);
        const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
        return validYMD(y, mo, d) ? { ok: true, value: ymd(y, mo, d) } : { ok: false };
    }
    return { ok: false };
}

/** yes/no with common Vietnamese + English spellings. "" -> ok("no"). */
export function parseYesNo(s: string): Parsed<"yes" | "no"> {
    const t = headerKey(s);
    if (t === "") return { ok: true, value: "no" };
    if (["yes", "y", "true", "1", "co", "x"].includes(t)) return { ok: true, value: "yes" };
    if (["no", "n", "false", "0", "khong"].includes(t)) return { ok: true, value: "no" };
    return { ok: false };
}

/** Levenshtein distance, early exit above `max`. */
export function editDistance(a: string, b: string, max = 2): number {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        let rowMin = i;
        for (let j = 1; j <= b.length; j++) {
            const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            cur.push(v);
            if (v < rowMin) rowMin = v;
        }
        if (rowMin > max) return max + 1;
        prev = cur;
    }
    return prev[b.length];
}
