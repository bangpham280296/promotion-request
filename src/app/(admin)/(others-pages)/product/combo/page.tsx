import type { Metadata } from "next";
import ComboTable from "@/components/(product)/combo/ComboTable";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
    title: "Combo Management | Promotions Request Management System",
    description: "Manage all combo items from promotion requests.",
};

export default async function ComboPage() {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect("/signin");

    return (
        <div>
            <div className="mb-6">
                <h2 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
                    Combo Management
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                    All combo items from promotion requests. Click a row to view details.
                </p>
            </div>
            <ComboTable />
        </div>
    );
}
