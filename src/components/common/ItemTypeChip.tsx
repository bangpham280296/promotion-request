const TYPE_STYLES: Record<string, string> = {
    item: "bg-gray-100 text-gray-700 dark:bg-white/[0.06] dark:text-gray-300",
    combo: "bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300",
    discount: "bg-orange-50 text-orange-700 dark:bg-orange-500/10 dark:text-orange-300",
};

const LABELS: Record<string, string> = { item: "Item", combo: "Combo", discount: "Discount" };

/**
 * Small type label for a promotion detail row. Rows saved before itemtype
 * existed are inferred the same way the edit modals do ("|" = combo).
 */
export default function ItemTypeChip({ itemtype, description }: { itemtype?: string | null; description?: string | null }) {
    const raw = String(itemtype ?? "").trim().toLowerCase();
    const type = raw || (String(description ?? "").includes("|") ? "combo" : "item");
    const style = TYPE_STYLES[type] ?? TYPE_STYLES.item;
    return (
        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${style}`}>
            {LABELS[type] ?? type}
        </span>
    );
}
