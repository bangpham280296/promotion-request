// Run: node --experimental-strip-types --test tests/requestImport.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMoney, parseDate, parseYesNo, parseIntStrict, normText, normCode, headerKey } from "../src/lib/import/request/normalize.ts";
import { parseSheets } from "../src/lib/import/request/parseSheets.ts";
import { buildPlan } from "../src/lib/import/request/plan.ts";
import { readWorkbook, ImportFileError } from "../src/lib/import/request/readWorkbook.ts";
import { buildWorkbook, rowsToRaw } from "../src/lib/import/request/workbook.ts";
import { orderByGroup, toggleOr, isOrWithPrevious } from "../src/lib/import/request/groups.ts";
import type { MasterItem, RawComp, RawSheet } from "../src/lib/import/request/types.ts";

const master: MasterItem[] = [
    { code: "100002", name: "2 Fried Chicken", price: 72000, active: true },
    { code: "300002", name: "Burger Shrimp", price: 45000, active: true },
    { code: "700070", name: "Pepsi (STD) CBO", price: 11500, active: true },
    { code: "400026", name: "Pasta X.xich Ga", price: 37000, active: true },
    { code: "700099", name: "Old Drink", price: 10000, active: false },
];
const serviceTypes = ["Dine-in", "Delivery", "Take-away"];

const linesHeader = ["Type", "Item Code", "Item Name", "Price", "Service Type", "Discount", "Start Date", "End Date", "Notes"];
const compsHeader = ["Combo Code", "Group", "Item Code", "Item Name (auto)", "Unit Price (auto)", "Qty"];
const sheets = (lines: unknown[][], comps: unknown[][] = []): RawSheet[] => [
    { name: "Lines", rows: [linesHeader, ...lines] },
    { name: "Combo components", rows: [compsHeader, ...comps] },
];
const oneSheet = (rows: unknown[][]): RawSheet[] => [
    { name: "Request Details", rows: [["Type", "Item Code", "Item Name", "Price", "Qty", "Group", "Service Type", "Discount", "Start Date", "End Date", "Notes"], ...rows] },
];
const plan = (s: RawSheet[], extra: Partial<Parameters<typeof buildPlan>[1]> = {}) =>
    buildPlan(parseSheets(s), { master, serviceTypes, ...extra });
const codes = (p: ReturnType<typeof plan>) => p.issues.map((i) => i.code).sort();

// ── normalizers ─────────────────────────────────────────────────────────────
test("parseMoney understands Vietnamese number spellings", () => {
    for (const s of ["55000", "55.000", "55,000", "55 000đ", "55000 VND", " 55.000 ₫ "]) {
        assert.deepEqual(parseMoney(s), { ok: true, value: 55000 }, s);
    }
    assert.deepEqual(parseMoney(""), { ok: true, value: null });
    assert.deepEqual(parseMoney("1,5"), { ok: true, value: 1.5 });
    for (const s of ["abc", "-5", "5k"]) assert.equal(parseMoney(s).ok, false, s);
});

test("parseDate: day first, real calendar dates only", () => {
    assert.deepEqual(parseDate("03/04/2025"), { ok: true, value: "2025-04-03" });
    assert.deepEqual(parseDate("3-4-25"), { ok: true, value: "2025-04-03" });
    assert.deepEqual(parseDate("2025-07-31"), { ok: true, value: "2025-07-31" });
    assert.deepEqual(parseDate(""), { ok: true, value: "" });
    assert.equal(parseDate("31/02/2025").ok, false);
    assert.equal(parseDate("13/13/2025").ok, false);
    assert.equal(parseDate("hôm qua").ok, false);
});

test("parseYesNo / parseIntStrict / text helpers", () => {
    assert.deepEqual(parseYesNo(""), { ok: true, value: "no" });
    assert.deepEqual(parseYesNo("Có"), { ok: true, value: "yes" });
    assert.deepEqual(parseYesNo("Không"), { ok: true, value: "no" });
    assert.equal(parseYesNo("maybe").ok, false);
    assert.deepEqual(parseIntStrict("2.0"), { ok: true, value: 2 });
    assert.equal(parseIntStrict("2.5").ok, false);
    assert.equal(normCode(100002), "100002");
    assert.equal(normCode("100002.0"), "100002");
    // NFD (decomposed) Vietnamese == NFC
    assert.equal(normText("Gà rán".normalize("NFD")), "Gà rán".normalize("NFC"));
    assert.equal(headerKey("Mã món"), "mamon");
});

// ── happy path ──────────────────────────────────────────────────────────────
test("combo with OR group builds the DB description and resolves name/price from master", () => {
    const p = plan(
        sheets(
            [["combo", "COMBO01", "Chicken + Drink", "65000", "Dine-in", "no", "01/07/2025", "31/07/2025", "note"]],
            [
                ["COMBO01", 1, 100002, "WRONG NAME IN FILE", 1, 1],
                ["COMBO01", 1, "300002", "", "", 1],
                ["COMBO01", 2, "700070", "", "", 2],
            ]
        )
    );
    assert.equal(p.errorCount, 0, JSON.stringify(p.issues));
    assert.equal(p.canImport, true);
    const row = p.rows[0];
    assert.equal(row.itemtype, "combo");
    assert.equal(row.startdate, "2025-07-01");
    assert.equal(row._descriptionFull, "100002|2 Fried Chicken|1|72000|72000 OR 300002|Burger Shrimp|1|45000|45000 + 700070|Pepsi (STD) CBO|2|23000|11500");
    assert.equal(row.description, "100002|2 Fried Chicken|72000 (1) OR 300002|Burger Shrimp|45000 (1) + 700070|Pepsi (STD) CBO|11500 (2)");
    assert.equal(row.price, 65000);
    assert.equal(p.stats.combos, 1);
    assert.equal(p.stats.components, 3);
});

test("a new item of the same file can be a component; its file price is used", () => {
    const p = plan(
        sheets(
            [
                ["item", "150001", "New Wrap", "30000", "Dine-in", "", "", "", ""],
                ["combo", "20001", "Wrap + Pepsi", "40000", "Delivery", "", "", "", ""],
            ],
            [
                ["20001", 1, "150001", "", "", 1],
                ["20001", 2, "700070", "", "", 1],
            ]
        )
    );
    assert.equal(p.errorCount, 0, JSON.stringify(p.issues));
    assert.equal(p.rows.length, 2);
    assert.match(p.rows[1]._descriptionFull!, /^150001\|New Wrap\|1\|30000\|30000 \+ 700070/);
    assert.deepEqual(p.rows.map((r) => r.no), [1, 2]);
});

test("type is inferred; discount rows get generated metadata; row numbers continue", () => {
    const p = plan(
        sheets([
            ["", "150001", "New Wrap", "30000", "", "", "", "", ""],
            ["discount", "DISC01", "Discount 10%", "10000", "Dine-in", "yes", "", "", "10% off"],
        ]),
        { startNo: 5 }
    );
    assert.equal(p.errorCount, 0, JSON.stringify(p.issues));
    assert.equal(p.rows[0].itemtype, "item");
    assert.equal(p.rows[1].metadata?.title_en, "Discount 10%");
    assert.equal(p.rows[1].metadata?.short_description_vi, "10% off");
    assert.deepEqual(p.rows.map((r) => r.no), [6, 7]);
});

test("name empty on an item known in master is filled from master", () => {
    const p = plan(sheets([["item", "700070", "", "11500", "", "", "", "", ""]]));
    assert.equal(p.errorCount, 0);
    assert.equal(p.rows[0].itemname, "Pepsi (STD) CBO");
});

test("sanitizes separators so descriptions can never break the parser", () => {
    const m: MasterItem[] = [
        { code: "A1", name: "Fish | Chips + Sauce OR more", price: 1000, active: true },
        { code: "A2", name: "Cola", price: 1000, active: true },
    ];
    const p = buildPlan(parseSheets(sheets([["combo", "10001", "X", "", "", "", "", "", ""]], [["10001", 1, "A1", "", "", 1], ["10001", 2, "A2", "", "", 1]])), { master: m });
    assert.equal(p.errorCount, 0, JSON.stringify(p.issues));
    assert.equal(p.rows[0]._descriptionFull!.split(" + ").length, 2);
    assert.ok(!p.rows[0]._descriptionFull!.includes(" OR "));
});

// ── errors: everything blocks the import ─────────────────────────────────────
test("unknown component code is an error with a suggestion", () => {
    const p = plan(sheets([["combo", "10001", "C", "1000", "", "", "", "", ""]], [["10001", 1, "100003", "", "", 1], ["10001", 2, "700070", "", "", 1]]));
    const issue = p.issues.find((i) => i.code === "E_COMP_ITEM_UNKNOWN")!;
    assert.ok(issue);
    assert.match(issue.message, /100002 – 2 Fried Chicken/);
    assert.equal(p.canImport, false);
    assert.equal(p.rows.length, 0); // all or nothing
});

test("structural combo errors", () => {
    const p = plan(
        sheets(
            [
                ["combo", "10001", "One group", "", "", "", "", "", ""],
                ["combo", "10002", "Empty", "", "", "", "", "", ""],
                ["item", "150001", "Has comps", "", "", "", "", "", ""],
            ],
            [
                ["10001", 1, "100002", "", "", 1],
                ["10001", 1, "300002", "", "", 1],
                ["150001", 1, "100002", "", "", 1],
                ["GHOST", 1, "100002", "", "", 1],
                ["", 1, "100002", "", "", 1],
            ]
        )
    );
    const c = codes(p);
    assert.ok(c.includes("E_COMBO_MIN_GROUPS"));
    assert.ok(c.includes("E_COMBO_NO_COMPONENTS"));
    assert.ok(c.includes("E_NOT_COMBO"));
    assert.equal(c.filter((x) => x === "E_COMP_ORPHAN").length, 2); // GHOST + blank combo code (150001 is a real row, so it is E_NOT_COMBO)
});

test("combo price above the component total is rejected (max per OR group)", () => {
    // groups: max(72000, 45000)=72000 + 11500 = 83500
    const rows = (price: string) =>
        plan(sheets([["combo", "10001", "C", price, "", "", "", "", ""]], [["10001", 1, "100002", "", "", 1], ["10001", 1, "300002", "", "", 1], ["10001", 2, "700070", "", "", 1]]));
    assert.ok(codes(rows("83501")).includes("E_COMBO_PRICE_EXCEEDS"));
    assert.equal(rows("83500").errorCount, 0);
});

test("line level validation", () => {
    const p = plan(
        sheets([
            ["gift", "A", "x", "", "", "", "", "", ""],
            ["item", "", "no code", "", "", "", "", "", ""],
            ["item", "B", "", "", "", "", "", "", ""],
            ["item", "C", "bad price", "55k", "", "", "", "", ""],
            ["item", "D", "bad date", "1000", "", "", "31/02/2025", "", ""],
            ["item", "E", "range", "1000", "", "", "10/07/2025", "01/07/2025", ""],
            ["item", "F", "bad service", "1000", "Mars", "", "", "", ""],
            ["item", "G", "bad discount", "1000", "", "maybe", "", "", ""],
        ])
    );
    for (const code of ["E_TYPE_INVALID", "E_CODE_EMPTY", "E_NAME_EMPTY", "E_PRICE_INVALID", "E_DATE_INVALID", "E_DATE_RANGE", "E_SERVICE_INVALID", "E_DISCOUNT_INVALID"]) {
        assert.ok(codes(p).includes(code), code);
    }
});

test("component qty / group / duplicates", () => {
    const p = plan(
        sheets([["combo", "10001", "C", "", "", "", "", "", ""]], [
            ["10001", 1, "100002", "", "", 11],
            ["10001", "x", "300002", "", "", 1],
            ["10001", 2, "700070", "", "", 1],
            ["10001", 2, "700070", "", "", 1],
        ])
    );
    const c = codes(p);
    assert.ok(c.includes("E_COMP_QTY"));
    assert.ok(c.includes("E_COMP_GROUP"));
    assert.ok(c.includes("E_COMP_DUP"));
});

test("a combo cannot be a component", () => {
    const p = plan(
        sheets([["combo", "10001", "A", "", "", "", "", "", ""], ["combo", "10002", "B", "", "", "", "", "", ""]], [
            ["10002", 1, "10001", "", "", 1],
            ["10002", 2, "700070", "", "", 1],
            ["10001", 1, "100002", "", "", 1],
            ["10001", 2, "700070", "", "", 1],
        ])
    );
    assert.ok(codes(p).includes("E_COMP_IS_COMBO"));
});

test("duplicates: inside the file and against the current table", () => {
    const p = plan(sheets([["item", "150001", "A", "1000", "", "", "", "", ""], ["item", "150001", "A2", "1000", "", "", "", "", ""]]), {
        existingRows: [{ itemcode: "150001", itemtype: "item" }],
    });
    assert.ok(codes(p).includes("E_DUP_IN_FILE"));
    assert.ok(codes(p).includes("E_DUP_EXISTING"));
});

test("components can use items already in the table", () => {
    const p = plan(sheets([["combo", "10001", "C", "", "", "", "", "", ""]], [["10001", 1, "150009", "", "", 1], ["10001", 2, "700070", "", "", 1]]), {
        existingRows: [{ itemcode: "150009", itemtype: "item", itemname: "Table Item", price: 20000 }],
    });
    assert.equal(p.errorCount, 0, JSON.stringify(p.issues));
});

test("warnings do not block: price change, name mismatch, inactive, combo code range, missing price", () => {
    const p = plan(
        sheets(
            [
                ["item", "100002", "Other Name", "70000", "", "", "", "", ""],
                ["item", "700099", "Old Drink", "10000", "", "", "", "", ""],
                ["item", "150001", "No price", "", "", "", "", "", ""],
                ["combo", "30000", "Combo", "", "", "", "", "", ""],
            ],
            [["30000", 1, "700070", "", "", 1], ["30000", 2, "300002", "", "", 1]]
        )
    );
    assert.equal(p.errorCount, 0, JSON.stringify(p.issues));
    assert.equal(p.canImport, true);
    for (const code of ["W_PRICE_CHANGE", "W_NAME_MISMATCH", "W_ITEM_INACTIVE", "W_PRICE_MISSING", "W_COMBO_CODE_RANGE"]) {
        assert.ok(codes(p).includes(code), code);
    }
});

test("empty / unrecognizable files", () => {
    assert.ok(codes(plan([{ name: "Sheet1", rows: [["foo", "bar"], [1, 2]] }])).includes("E_NO_LINES_SHEET"));
    assert.ok(codes(plan(sheets([]))).includes("E_EMPTY"));
    assert.equal(plan(sheets([])).canImport, false);
});

// ── tolerant parsing ─────────────────────────────────────────────────────────
test("headers: any case/accents/order, extra columns ignored, header not on row 1", () => {
    const s: RawSheet[] = [
        {
            name: "Data",
            rows: [
                ["Báo cáo request"],
                [],
                ["GHI CHÚ", "Mã món", "TÊN MÓN", "loại", "Giá", "Từ ngày", "Cột lạ"],
                ["hi", 150001, "New Wrap", "item", "30.000", "", "x"],
            ],
        },
    ];
    const p = plan(s);
    assert.equal(p.errorCount, 0, JSON.stringify(p.issues));
    assert.equal(p.rows[0].itemcode, "150001");
    assert.equal(p.rows[0].price, 30000);
});

test("legacy Description column is converted and re-resolved from master", () => {
    const desc = "100002|2 Fried Chicken|72000 (1) + 400026|Pasta X.xich Ga|37000 (1) OR 300002|Burger Shrimp|45000 (1) + 700070|Pepsi (STD) CBO|8500 (2)";
    const s: RawSheet[] = [
        {
            name: "Request Detail",
            rows: [
                ["Item Code", "Item Name", "Type", "Description", "Service Type", "Discount", "Price", "Start Date", "End Date", "Notes"],
                ["COMBO01", "Chicken + Drink", "combo", desc, "Dine-in", "no", 65000, "01/07/2025", "31/07/2025", ""],
            ],
        },
    ];
    const parsed = parseSheets(s);
    assert.equal(parsed.legacy, true);
    assert.equal(parsed.comps.length, 4);
    const p = buildPlan(parsed, { master, serviceTypes });
    assert.equal(p.errorCount, 0, JSON.stringify(p.issues));
    // 8500 in the old file is ignored: master says 11500
    assert.match(p.rows[0]._descriptionFull!, /700070\|Pepsi \(STD\) CBO\|2\|23000\|11500$/);
});

// ── real xlsx round trip ─────────────────────────────────────────────────────
test("export -> read -> plan returns the same rows (round trip)", async () => {
    const original = plan(
        sheets(
            [
                ["item", "150001", "New Wrap", "30000", "Dine-in,Delivery", "no", "01/07/2025", "31/07/2025", "n1"],
                ["combo", "20001", "Wrap + Chicken", "60000", "Delivery", "no", "01/07/2025", "", ""],
                ["discount", "DISC01", "Disc", "10000", "Dine-in", "yes", "", "", "10% off"],
            ],
            [
                ["20001", 1, "150001", "", "", 1],
                ["20001", 1, "300002", "", "", 1],
                ["20001", 2, "700070", "", "", 2],
            ]
        )
    ).rows;
    assert.equal(original.length, 3);

    const { lines, comps } = rowsToRaw(original);
    const buf = await buildWorkbook({ lines, comps, master, serviceTypes });
    const sheetsBack = await readWorkbook(buf);
    assert.deepEqual(sheetsBack.map((s) => s.name), ["Request Details", "Guide"]); // hidden sheets skipped, Guide is last
    const parsed = parseSheets(sheetsBack);
    assert.equal(parsed.legacy, false);
    const back = buildPlan(parsed, { master, serviceTypes });
    assert.equal(back.errorCount, 0, JSON.stringify(back.issues));
    const strip = (r: (typeof original)[number]) => ({ ...r, metadata: undefined });
    assert.deepEqual(back.rows.map(strip), original.map(strip));
});

test("the blank template parses as an empty file, not as garbage", async () => {
    const buf = await buildWorkbook({ master, serviceTypes });
    const parsed = parseSheets(await readWorkbook(buf));
    assert.equal(parsed.lines.length, 0);
    assert.equal(parsed.comps.length, 0); // formula-only rows are skipped
    assert.ok(buildPlan(parsed, { master }).issues.some((i) => i.code === "E_EMPTY"));
});

test("error report can be fixed and re-uploaded", async () => {
    const parsed = parseSheets(
        sheets([["combo", "10001", "C", "1000", "", "", "", "", ""]], [["10001", 1, "100003", "", "", 1], ["10001", 2, "700070", "", "", 1]])
    );
    const p = buildPlan(parsed, { master });
    assert.equal(p.canImport, false);
    const buf = await buildWorkbook({ lines: parsed.lines, comps: parsed.comps, master, issues: p.issues });
    const back = parseSheets(await readWorkbook(buf));
    assert.deepEqual(back.lines.map((l) => l.code), ["10001"]);
    assert.deepEqual(back.comps.map((c) => c.itemCode), ["100003", "700070"]);
    assert.ok(back.comps.every((c) => c.parentId === back.lines[0].id));
});

test("rejects old .xls / non-zip files with a clear message", async () => {
    const fake = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]).buffer;
    await assert.rejects(() => readWorkbook(fake), (e: unknown) => e instanceof ImportFileError && /xlsx/.test((e as Error).message));
});

// ── single-sheet layout: components sit under their combo ────────────────────
test("one sheet: components under a combo, blank Group = own group", () => {
    const p = plan(
        oneSheet([
            ["item", "150001", "New Wrap", 30000, "", "", "Dine-in", "", "", "", ""],
            ["combo", "20001", "Wrap + Chicken", 60000, "", "", "Delivery", "no", "01/07/2025", "", ""],
            ["component", "150001", "", "", 1, 1],
            ["component", "300002", "", "", 1, 1],
            ["component", "700070", "", "", 2, ""],
            ["item", "100002", "2 Fried Chicken", 72000, "", "", "", "", "", "", ""],
        ])
    );
    assert.equal(p.errorCount, 0, JSON.stringify(p.issues));
    assert.equal(p.rows.length, 3);
    assert.equal(p.rows[1]._descriptionFull, "150001|New Wrap|1|30000|30000 OR 300002|Burger Shrimp|1|45000|45000 + 700070|Pepsi (STD) CBO|2|23000|11500");
    assert.equal(p.rows[2].itemcode, "100002"); // the row after the components is a normal line again
});

test("one sheet: two combos with the same component codes stay separate", () => {
    const p = plan(
        oneSheet([
            ["combo", "20001", "A", "", "", "", "", "", "", "", ""],
            ["component", "100002", "", "", 1, 1],
            ["component", "700070", "", "", 1, 2],
            ["combo", "20002", "B", "", "", "", "", "", "", "", ""],
            ["component", "300002", "", "", 1, 1],
            ["component", "700070", "", "", 3, 2],
        ])
    );
    assert.equal(p.errorCount, 0, JSON.stringify(p.issues));
    assert.match(p.rows[0]._descriptionFull!, /^100002\|/);
    assert.match(p.rows[1]._descriptionFull!, /^300002\|.*700070\|Pepsi \(STD\) CBO\|3\|34500\|11500$/);
});

test("one sheet: component with no combo above it, and components under a non-combo", () => {
    const p = plan(
        oneSheet([
            ["component", "100002", "", "", 1, 1],
            ["item", "150001", "New Wrap", 30000, "", "", "", "", "", "", ""],
            ["component", "700070", "", "", 1, 1],
        ])
    );
    assert.ok(codes(p).includes("E_COMP_ORPHAN"));
    assert.ok(codes(p).includes("E_NOT_COMBO"));
});

test("a blank Type above components is treated as a combo", () => {
    const p = plan(oneSheet([["", "20001", "A", "", "", "", "", "", "", "", ""], ["component", "100002", "", "", 1, 1], ["component", "700070", "", "", 1, 2]]));
    assert.equal(p.errorCount, 0, JSON.stringify(p.issues));
    assert.equal(p.rows[0].itemtype, "combo");
});

test("error messages are plain English", () => {
    const p = plan(oneSheet([["combo", "20001", "A", "", "", "", "", "", "", "", ""], ["component", "100003", "", "", 1, 1]]));
    for (const i of p.issues) assert.ok(!/[à-ỹ]/i.test(i.message), i.message);
    assert.ok(p.issues.some((i) => /was not found in the system\. Did you mean/.test(i.message)));
});

test("combo price above the components total: clear English error, row blocked, max price exposed", () => {
    const p = plan(oneSheet([
        ["combo", "20001", "Chicken + Drink", 99000, "", "", "", "", "", "", ""],
        ["component", "100002", "", "", 1, 1],
        ["component", "300002", "", "", 1, 1],
        ["component", "700070", "", "", 1, 2],
    ]));
    const issue = p.issues.find((i) => i.code === "E_COMBO_PRICE_EXCEEDS")!;
    assert.ok(issue);
    assert.equal(issue.severity, "error");
    assert.match(issue.message, /combo price \(99[.,]000\) is higher than the total price of its components \(83[.,]500\)/i);
    assert.deepEqual(issue.target, { kind: "line", id: p.lines[0].line.id, field: "price" });
    assert.equal(p.lines[0].componentTotal, 83500);
    assert.equal(p.canImport, false);
    assert.equal(p.rows.length, 0);
});

test("combo price equal to or below the total is accepted; quantity counts", () => {
    const rows = (price: number) => plan(oneSheet([["combo", "20001", "C", price, "", "", "", "", "", "", ""], ["component", "100002", "", "", 2, 1], ["component", "700070", "", "", 1, 2]]));
    assert.equal(rows(155500).errorCount, 0); // 2 x 72000 + 11500
    assert.ok(rows(155501).issues.some((i) => i.code === "E_COMBO_PRICE_EXCEEDS"));
});

// ── component limit (same counting as the manual combo editor) ───────────────
const many = (n: number, qty = 1) =>
    oneSheet([
        ["combo", "20001", "Big combo", "", "", "", "", "", "", "", ""],
        ...Array.from({ length: n }, (_, i) => ["component", i % 2 ? "700070" : "100002", "", "", qty, i + 1]),
    ]);

test("a combo may have 10 components, not 11 (every group counts its Qty)", () => {
    assert.equal(plan(many(10)).issues.filter((i) => i.code === "E_COMBO_TOO_MANY").length, 0);
    const p = plan(many(11));
    const issue = p.issues.find((i) => i.code === "E_COMBO_TOO_MANY")!;
    assert.ok(issue);
    assert.match(issue.message, /has 11 components, but the maximum is 10/);
    assert.equal(p.lines[0].componentQty, 11);
    assert.equal(p.canImport, false);
});

test("component limit uses Qty: 5 groups x Qty 2 = 10 is fine, x3 = 15 is not", () => {
    assert.ok(!codes(plan(many(5, 2))).includes("E_COMBO_TOO_MANY"));
    assert.ok(codes(plan(many(5, 3))).includes("E_COMBO_TOO_MANY"));
});

test("OR alternatives do not add to the component count", () => {
    // 10 groups, each with 3 alternatives -> counts 10, not 30
    const rows: unknown[][] = [["combo", "20001", "C", "", "", "", "", "", "", "", ""]];
    for (let g = 1; g <= 10; g++) for (const code of ["100002", "300002", "700070"]) rows.push(["component", code, "", "", 1, g]);
    const p = plan(oneSheet(rows));
    assert.equal(p.lines[0].componentQty, 10);
    assert.ok(!codes(p).includes("E_COMBO_TOO_MANY"));
    // ... and an 11th group tips it over
    rows.push(["component", "100002", "", "", 1, 11]);
    assert.ok(codes(plan(oneSheet(rows))).includes("E_COMBO_TOO_MANY"));
});

test("alternatives count once, with the Qty of the first one in the group (like the editor)", () => {
    const p = plan(oneSheet([
        ["combo", "20001", "C", "", "", "", "", "", "", "", ""],
        ["component", "100002", "", "", 2, 1],
        ["component", "300002", "", "", 9, 1], // alternative: ignored for the count
        ["component", "700070", "", "", 3, 2],
    ]));
    assert.equal(p.lines[0].componentQty, 5);
});

// ── OR / AND connectors ──────────────────────────────────────────────────────
const comp = (id: string, group: string): RawComp => ({ id, srcRow: 0, parentId: "l1", comboCode: "C", group, itemCode: id, qty: "1" });
const groups = (m: Map<string, string>, ids: string[]) => ids.map((i) => m.get(i));

test("orderByGroup puts alternatives together and keeps file order inside a group", () => {
    const o = orderByGroup([comp("a", "2"), comp("b", "1"), comp("c", "2"), comp("d", ""), comp("e", "x")]);
    assert.deepEqual(o.map((c) => c.id), ["b", "a", "c", "d", "e"]);
});

test("toggling AND -> OR joins a component to the group above and renumbers", () => {
    // 1 | 2 | 3  -> make the 3rd an alternative of the 2nd
    const ordered = [comp("a", "1"), comp("b", "2"), comp("c", "3")];
    assert.deepEqual(groups(toggleOr(ordered, 2), ["a", "b", "c"]), ["1", "2", "2"]);
});

test("toggling OR -> AND splits an alternative into its own group", () => {
    const ordered = [comp("a", "1"), comp("b", "2"), comp("c", "2"), comp("d", "3")];
    assert.ok(isOrWithPrevious(ordered, 2));
    // c leaves b's group; d keeps its own
    assert.deepEqual(groups(toggleOr(ordered, 2), ["a", "b", "c", "d"]), ["1", "2", "3", "4"]);
});

test("toggling in the middle of an OR run keeps the rest of the run together", () => {
    // user's example: burger OR rice OR fries (group 2); break the link before fries
    const ordered = [comp("chicken", "1"), comp("burger", "2"), comp("rice", "2"), comp("fries", "2"), comp("pepsi", "3")];
    assert.deepEqual(groups(toggleOr(ordered, 3), ordered.map((c) => c.id)), ["1", "2", "2", "3", "4"]);
    // and back to OR again
    const split = [comp("chicken", "1"), comp("burger", "2"), comp("rice", "2"), comp("fries", "3"), comp("pepsi", "4")];
    assert.deepEqual(groups(toggleOr(split, 3), split.map((c) => c.id)), ["1", "2", "2", "2", "3"]);
});

test("blank groups are each their own AND part; toggling makes them explicit", () => {
    const ordered = [comp("a", ""), comp("b", ""), comp("c", "")];
    assert.ok(!isOrWithPrevious(ordered, 1));
    assert.deepEqual(groups(toggleOr(ordered, 1), ["a", "b", "c"]), ["1", "1", "2"]);
});

test("the user's example: chicken, burger OR rice OR fries, pepsi x2", () => {
    const p = plan(oneSheet([
        ["combo", "20001", "Combo", "", "", "", "", "", "", "", ""],
        ["component", "100002", "", "", 1, 1],
        ["component", "300002", "", "", 1, 2],
        ["component", "400026", "", "", 1, 2],
        ["component", "700070", "", "", 2, 3],
    ]));
    assert.equal(p.errorCount, 0, JSON.stringify(p.issues));
    assert.equal(p.lines[0].componentQty, 4); // 1 + 1 (OR counts once) + 2
});
