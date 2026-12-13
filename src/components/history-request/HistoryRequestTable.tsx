"use client";

import React, { useState } from "react";
import {
    Table,
    TableBody,
    TableCell,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import Badge from "@/components/ui/badge/Badge";
import Pagination from "@/components/tables/Pagination";
import Input from "@/components/form/input/InputField";
import Select from "@/components/form/Select";
import { useUserRequests } from "@/hooks/useUserRequests";
import { EyeIcon } from "@/icons";
import { useModal } from "@/hooks/useModal";
import RequestViewModal from "@/components/history-request/RequestViewModal";
import useAuth from "@/hooks/useAuth";

const statusBadgeColor = (name: string): "success" | "warning" | "error" | "info" => {
    const n = name.toLowerCase();
    if (n === "actived" || n === "active" || n === "approved") return "success";
    if (n === "inactive" || n === "rejected") return "error";
    if (n === "pending") return "warning";
    return "info";
};

import TableSkeleton from "@/components/common/TableSkeleton";

export default function HistoryRequestTable() {
    const { user, loading: authLoading } = useAuth();
    const userId = user?.id ?? null;
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("1");
    const [currentPage, setCurrentPage] = useState(1);
    const [selectedReq, setSelectedReq] = useState<any>(null);
    const { isOpen, openModal, closeModal } = useModal();

    const { requests, loading: requestLoading, error, editRequest, deactivateRequest } = useUserRequests(userId);

    const loading = authLoading || requestLoading;

    if (loading) return <TableSkeleton rows={8} title="My Promotion Requests" />;
    if (error) return <p className="p-4 text-red-500">Error: {error}</p>;

    const itemsPerPage = 10;

    const statusFilterOptions = [
        { value: "all", label: "All status" },
        { value: "1", label: "Actived" },
        { value: "2", label: "Inactive" },
    ];

    const filteredData = requests.filter((item) => {
        const matchesSearch =
            (item.requestcode ?? "").toLowerCase().includes(search.toLowerCase()) ||
            (item.promotionname ?? "").toLowerCase().includes(search.toLowerCase());
        const matchesStatus =
            statusFilter === "all" || String(item.stt?.id) === statusFilter;
        return matchesSearch && matchesStatus;
    });

    const totalPages = Math.ceil(filteredData.length / itemsPerPage);
    const paginatedData = filteredData.slice(
        (currentPage - 1) * itemsPerPage,
        currentPage * itemsPerPage
    );


    const daysFromNow = (dateStr: string) =>
        Math.round(
            (new Date(dateStr).setHours(0, 0, 0, 0) -
                new Date().setHours(0, 0, 0, 0)) /
            (1000 * 60 * 60 * 24)
        );

    const handleViewDetail = (req: any) => {
        setSelectedReq(req);
        openModal();
    };

    return (
        <div>
            <div className="rounded-xl border border-gray-200 bg-white dark:border-white/[0.05] dark:bg-white/[0.03]">
                <div className="p-4 flex items-center justify-between gap-4">
                    <Input
                        type="text"
                        placeholder="Search..."
                        className="border px-3 py-2 rounded"
                        defaultValue={search}
                        onChange={(e) => {
                            setSearch(e.target.value);
                            setCurrentPage(1);
                        }}
                    />
                    <div className="w-36 shrink-0">
                        <Select
                            options={statusFilterOptions}
                            defaultValue="1"
                            onChange={(val) => {
                                setStatusFilter(val);
                                setCurrentPage(1);
                            }}
                        />
                    </div>
                </div>
                <div className="max-w-full max-h-[65vh] overflow-x-auto overflow-y-auto">
                    <div className="min-w-[880px]">
                        <Table>
                            <TableHeader className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-white/[0.05]">
                                <TableRow>
                                    <TableCell isHeader className="px-5 py-3 w-[190px] max-w-[190px] font-medium text-gray-500 text-start text-theme-xs dark:text-gray-400 whitespace-nowrap">
                                        Request code
                                    </TableCell>
                                    <TableCell isHeader className="px-5 py-3 font-medium text-gray-500 text-start text-theme-xs dark:text-gray-400 whitespace-nowrap">
                                        Promotion name
                                    </TableCell>
                                    <TableCell isHeader className="px-5 py-3 font-medium text-gray-500 text-start text-theme-xs dark:text-gray-400 whitespace-nowrap">
                                        Requester & Department
                                    </TableCell>
                                    <TableCell isHeader className="px-5 py-3 font-medium text-gray-500 text-start text-theme-xs dark:text-gray-400 whitespace-nowrap">
                                        Start date
                                    </TableCell>
                                    <TableCell isHeader className="px-5 py-3 font-medium text-gray-500 text-start text-theme-xs dark:text-gray-400 whitespace-nowrap">
                                        End date
                                    </TableCell>
                                    <TableCell isHeader className="px-5 py-3 font-medium text-gray-500 text-start text-theme-xs dark:text-gray-400 whitespace-nowrap">
                                        Status
                                    </TableCell>
                                    <TableCell isHeader className="px-5 py-3 font-medium text-gray-500 text-start text-theme-xs dark:text-gray-400 whitespace-nowrap">
                                        Action
                                    </TableCell>
                                </TableRow>
                            </TableHeader>

                            <TableBody className="divide-y divide-gray-100 dark:divide-white/[0.05]">
                                {paginatedData.length === 0 ? (
                                    <TableRow>
                                        <TableCell
                                            colSpan={7}
                                            className="px-5 py-16 text-center text-sm text-gray-400"
                                        >
                                            <div className="flex flex-col items-center justify-center gap-2">
                                                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                                                    No requests found
                                                </p>
                                                <p className="text-xs text-gray-400 max-w-sm text-center">
                                                    Try changing the status filter or search keyword.
                                                </p>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    paginatedData.map((req) => {
                                        const startDays = daysFromNow(req.startdate);
                                        const endDays = daysFromNow(req.enddate);
                                        const isEndedOrInactive = endDays <= 0 || req.stt?.name?.toLowerCase() === "inactive";
                                        return (
                                            <TableRow className="hover:bg-gray-50/80 dark:hover:bg-white/[0.02] transition-colors" key={req.reqid}>
                                                <TableCell className="px-5 py-3 w-[190px] max-w-[190px] text-gray-500 text-start text-theme-sm dark:text-gray-400">
                                                    {req.requestcode}
                                                </TableCell>
                                                <TableCell className="px-5 py-3 text-gray-500 text-start text-theme-sm dark:text-gray-400">
                                                    {req.promotionname}
                                                </TableCell>
                                                <TableCell className="px-5 py-4 sm:px-6 text-start">
                                                    <div className="flex items-center gap-3">
                                                        <div>
                                                            <span className="block text-gray-500 text-theme-xs dark:text-gray-400">
                                                                {req.employees?.fullname}
                                                            </span>
                                                            <span className="block text-gray-500 text-theme-xs dark:text-gray-400">
                                                                {req.department?.deptname}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </TableCell>
                                                <TableCell className="px-5 py-3 text-gray-500 text-start text-theme-sm dark:text-gray-400 whitespace-nowrap">
                                                    <span className="block text-gray-500 text-theme-xs dark:text-gray-400 mb-1">
                                                        {req.startdate}
                                                    </span>
                                                    <Badge color={startDays > 1 ? "success" : startDays === 1 ? "warning" : isEndedOrInactive ? "error" : "info"}>
                                                        {startDays > 1 ? `Starts in ${startDays} days` : startDays === 1 ? "Starts tomorrow" : isEndedOrInactive ? "Started" : "Active"}
                                                    </Badge>
                                                </TableCell>
                                                <TableCell className="px-5 py-3 text-gray-500 text-start text-theme-sm dark:text-gray-400 whitespace-nowrap">
                                                    <span className="block text-gray-500 text-theme-xs dark:text-gray-400 mb-1">
                                                        {req.enddate}
                                                    </span>
                                                    <Badge color={endDays > 1 ? "success" : endDays === 1 ? "warning" : "error"}>
                                                        {endDays > 1 ? `Ends in ${endDays} days` : endDays === 1 ? "Ends tomorrow" : "Ended"}
                                                    </Badge>
                                                </TableCell>

                                                <TableCell className="px-5 py-3 text-start">
                                                    {req.stt ? (
                                                        <Badge color={statusBadgeColor(req.stt.name)}>
                                                            {req.stt.name.charAt(0).toUpperCase() + req.stt.name.slice(1)}
                                                        </Badge>
                                                    ) : (
                                                        <span className="text-gray-400 text-theme-xs">—</span>
                                                    )}
                                                </TableCell>
                                                <TableCell className="px-5 py-3 text-start">
                                                    <button
                                                        type="button"
                                                        aria-label="View request detail"
                                                        className="relative inline-flex items-center justify-center rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-white/[0.06] dark:hover:text-white transition-colors group cursor-pointer"
                                                        onClick={() => handleViewDetail(req)}
                                                    >
                                                        <EyeIcon />
                                                        <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 text-xs text-white bg-gray-800 dark:bg-gray-700 rounded whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
                                                            View detail
                                                        </span>
                                                    </button>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </div>
            </div>

            <div className="mt-4">
                <Pagination
                    currentPage={currentPage}
                    totalPages={totalPages}
                    onPageChange={(page) => setCurrentPage(page)}
                />
            </div>

            <RequestViewModal
                isOpen={isOpen}
                onClose={closeModal}
                request={selectedReq}
                onSave={editRequest}
                onDeactivate={deactivateRequest}
            />
        </div>
    );
}
