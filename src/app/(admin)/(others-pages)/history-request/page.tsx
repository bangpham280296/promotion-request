import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import HistoryRequestTable from "@/components/history-request/HistoryRequestTable";
import ComponentCard from "@/components/common/ComponentCard";

export const metadata: Metadata = {
    title: "My Requests | Promotions Request Management System",
    description: "View and manage your submitted promotion requests.",
};

export default async function HistoryRequestPage() {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect("/signin");

    return (
        <ComponentCard title="My Requests">
            <HistoryRequestTable />
        </ComponentCard>
    );
}
