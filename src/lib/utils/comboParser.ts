export interface ComboSubItem {
    code: string;
    name: string;
    qty: number;
    unitPrice: number | "";
    price: number | "";
}

export interface ComboGroup {
    groupId: number;
    items: ComboSubItem[];
}

/**
 * Tính thành tiền
 */
export const calcItemPrice = (unitPrice: number | "", qty: number | ""): number | "" => {
    if (unitPrice === "" || qty === "") return "";
    return Number(unitPrice) * Number(qty);
};

/**
 * Phân tích một segment thành phần combo (hỗ trợ DB format, Internal format 4/5 segments, Legacy format)
 */
export const parseComboSubItem = (part: string): ComboSubItem => {
    const segments = part.trim().split("|");

    if (segments.length >= 5) {
        // Internal format: code|name|qty|price|unitPrice
        const [code = "", name = "", qtyStr = "", , upStr = ""] = segments;
        const qty = qtyStr === "" || isNaN(Number(qtyStr)) ? 1 : Number(qtyStr);
        const unitPrice = upStr === "" || isNaN(Number(upStr)) ? "" : Number(upStr);
        return {
            code: code.trim(),
            name: name.trim(),
            qty,
            unitPrice,
            price: calcItemPrice(unitPrice, qty),
        };
    }

    if (segments.length === 4) {
        // Old internal format: code|name|qty|price (không có unitPrice)
        const [code = "", name = "", qtyStr = "", priceStr = ""] = segments;
        const qty = qtyStr === "" || isNaN(Number(qtyStr)) ? 1 : Number(qtyStr);
        const totalP = priceStr === "" || isNaN(Number(priceStr)) ? "" : Number(priceStr);
        const unitPrice = totalP !== "" && qty > 0 ? Math.round(Number(totalP) / qty) : totalP;
        return {
            code: code.trim(),
            name: name.trim(),
            qty,
            unitPrice,
            price: calcItemPrice(unitPrice, qty),
        };
    }

    if (segments.length === 3) {
        // DB format: code|name|unitPrice (qty)
        const [code = "", name = "", priceQty = ""] = segments;
        const qtyMatch = priceQty.match(/^(.*?)\s*\((\d+)\)\s*$/);
        if (qtyMatch) {
            const qty = Number(qtyMatch[2]);
            const unitPrice = qtyMatch[1].trim() === "" || isNaN(Number(qtyMatch[1].trim()))
                ? ""
                : Number(qtyMatch[1].trim());
            return {
                code: code.trim(),
                name: name.trim(),
                qty: qty || 1,
                unitPrice,
                price: calcItemPrice(unitPrice, qty || 1),
            };
        }
        return {
            code: code.trim(),
            name: name.trim(),
            qty: 1,
            unitPrice: priceQty === "" || isNaN(Number(priceQty)) ? "" : Number(priceQty),
            price: "",
        };
    }

    if (segments.length === 2) {
        // Legacy: code|name (qty)
        const [code = "", nameWithQty = ""] = segments;
        const qtyMatch = nameWithQty.match(/\s*\((\d+)\)\s*$/);
        const qty = qtyMatch ? Number(qtyMatch[1]) : 1;
        const cleanName = nameWithQty.replace(/\s*\(\d+\)\s*$/, "").trim();
        return {
            code: code.trim(),
            name: cleanName,
            qty: qty || 1,
            unitPrice: "",
            price: "",
        };
    }

    return {
        code: "",
        name: part.trim(),
        qty: 1,
        unitPrice: "",
        price: "",
    };
};

/**
 * Phân tích chuỗi mô tả Combo thành cấu trúc 2 cấp:
 * - Cấp 1 (Groups): Các nhóm thành phần chính nối nhau bởi " + "
 * - Cấp 2 (Alternatives): Các món thay thế qua lại (OR choices) trong nhóm nối nhau bởi " OR "
 */
export const parseComboGroups = (value: string | null | undefined): ComboGroup[] => {
    if (!value || !value.includes("|")) return [];
    return value
        .split(" + ")
        .filter(Boolean)
        .map((groupStr, groupIdx) => {
            const items = groupStr
                .split(" OR ")
                .filter(Boolean)
                .map((part) => parseComboSubItem(part));
            return {
                groupId: groupIdx,
                items,
            };
        });
};

/**
 * Định dạng chuỗi khi lưu DB: "code|name|unitPrice (qty)" nối bằng " + " và " OR "
 */
export const toDBDescription = (description: string): string => {
    if (!description || !description.includes("|")) return description;
    return description
        .split(" + ")
        .map((groupStr) =>
            groupStr
                .split(" OR ")
                .map((part) => {
                    const segments = part.trim().split("|");
                    if (segments.length >= 5) {
                        const [code = "", name = "", qty = "", , unitPrice = ""] = segments;
                        return `${code}|${name}|${unitPrice} (${qty})`;
                    }
                    return part.trim();
                })
                .join(" OR ")
        )
        .join(" + ");
};

/**
 * Format hiển thị ô Description trong Excel với ExcelJS Rich Text:
 * - Xuống dòng '\n' giữa các nhóm món chính kèm bullet '• '
 * - Nhánh thay thế (OR) hiển thị cùng dòng với chữ "OR" màu đỏ (FFFF0000)
 */
export const formatComboForExcel = (
    desc: string | null | undefined
): { richText: { text: string; font?: { bold?: boolean; color?: { argb: string } } }[] } | string => {
    if (!desc || !desc.includes("|")) return desc || "";

    const groups = parseComboGroups(desc);
    if (groups.length === 0) return desc || "";

    const richText: { text: string; font?: { bold?: boolean; color?: { argb: string } } }[] = [];

    groups.forEach((group, gi) => {
        const isLastGroup = gi === groups.length - 1;

        group.items.forEach((item, ai) => {
            const itemText = `${item.qty} ${item.name}${item.code ? ` (${item.code})` : ""}`;
            if (ai === 0) {
                richText.push({ text: `• ${itemText}` });
            } else {
                richText.push({ text: " " });
                richText.push({
                    text: "OR",
                    font: { bold: true, color: { argb: "FFFF0000" } }, // Màu đỏ nổi bật cho chữ OR
                });
                richText.push({ text: ` ${itemText}` });
            }
        });

        if (!isLastGroup) {
            richText.push({ text: "\n" });
        }
    });

    return { richText };
};

