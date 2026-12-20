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
import { startBadge, endBadge } from "@/lib/utils/requestDateBadge";
import RequestMobileCard, { requestStatusColor } from "@/components/common/RequestMobileCard";

const statusBadgeColor = requestStatusColor;

import TableSkeleton from "@/components/common/TableSkeleton";
import { statusLabel } from "@/lib/utils/statusLabel";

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
        { value: "1", label: "Active" },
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

    const handleViewDetail = (req: any) => {
        setSelectedReq(req);
        openModal();
    };

    return (
        <div>
            <div className="lg:rounded-xl lg:border lg:border-gray-200 lg:bg-white lg:dark:border-white/[0.05] lg:dark:bg-white/[0.03]">
                <div className="pb-4 lg:p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <div className="w-full sm:w-auto">
                        <Input
                            type="text"
                            placeholder="Search code or name"
                            aria-label="Search my requests by code or promotion name"
                            className="border px-3 py-2 rounded"
                            defaultValue={search}
                            onChange={(e) => {
                                setSearch(e.target.value);
                                setCurrentPage(1);
                            }}
                        />
                    </div>
                    <div className="w-full sm:w-36 sm:shrink-0">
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
                {/* Phones/tablets: one card per request (two columns from 768px) */}
                <ul className="space-y-3 md:grid md:grid-cols-2 md:gap-3 md:space-y-0 lg:hidden" aria-label="My promotion requests">
                    {paginatedData.length === 0 ? (
                        <li className="md:col-span-2 rounded-xl border border-dashed border-gray-200 px-4 py-10 text-center dark:border-white/[0.08]">
                            <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">No requests found</p>
                            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Try changing the status filter or search keyword.</p>
                        </li>
                    ) : (
                        paginatedData.map((req) => (
                            <li key={req.reqid}>
                                <RequestMobileCard
                                    req={req}
                                    itemCount={Array.isArray(req.promotiondetail) ? req.promotiondetail.length : null}
                                    onOpen={() => handleViewDetail(req)}
                                />
                            </li>
                        ))
                    )}
                </ul>

                <div className="hidden lg:block max-w-full max-h-[65vh] overflow-x-auto overflow-y-auto">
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
                                        const start = startBadge(req);
                                        const end = endBadge(req);
                                        return (
                                            <TableRow
                                                className="hover:bg-gray-50/80 dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
                                                key={req.reqid}
                                                onClick={() => {
                                                    // Selecting text (e.g. to copy a code) should not open the detail.
                                                    if (!window.getSelection()?.toString()) handleViewDetail(req);
                                                }}
                                            >
                                                <TableCell className="px-5 py-3 w-[190px] max-w-[190px] text-gray-500 text-start text-theme-sm dark:text-gray-400">
                                                    <span className="block">{req.requestcode}</span>
                                                    {Array.isArray(req.promotiondetail) && (
                                                        <span className="block text-theme-xs text-gray-500 dark:text-gray-400">
                                                            {req.promotiondetail.length} item{req.promotiondetail.length !== 1 ? "s" : ""}
                                                        </span>
                                                    )}
                                                </TableCell>
                                                <TableCell className="px-5 py-3 text-start text-theme-sm text-gray-700 dark:text-gray-300">
                                                    {req.promotionname}
                                                </TableCell>
                                                <TableCell className="px-5 py-3 text-start text-theme-sm">
                                                    <span className="text-gray-700 dark:text-gray-300">{req.employees?.fullname}</span>
                                                    {req.department?.deptname && (
                                                        <span className="text-gray-500 dark:text-gray-400"> · {req.department.deptname}</span>
                                                    )}
                                                </TableCell>
                                                <TableCell className="px-5 py-3 text-gray-500 text-start text-theme-sm dark:text-gray-400 whitespace-nowrap">
                                                    <span className="block text-gray-500 text-theme-xs dark:text-gray-400 mb-1">
                                                        {req.startdate}
                                                    </span>
                                                    <Badge color={start.color}>{start.label}</Badge>
                                                </TableCell>
                                                <TableCell className="px-5 py-3 text-gray-500 text-start text-theme-sm dark:text-gray-400 whitespace-nowrap">
                                                    <span className="block text-gray-500 text-theme-xs dark:text-gray-400 mb-1">
                                                        {req.enddate}
                                                    </span>
                                                    <Badge color={end.color}>{end.label}</Badge>
                                                </TableCell>

                                                <TableCell className="px-5 py-3 text-start">
                                                    {req.stt ? (
                                                        <Badge color={statusBadgeColor(req.stt.name)}>
                                                            {statusLabel(req.stt.name)}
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
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleViewDetail(req);
                                                        }}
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
