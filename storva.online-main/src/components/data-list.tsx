import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export type Column<T> = {
  header: string;
  cell: (row: T) => ReactNode;
  align?: "right";
  /** The cell holds its own controls, so a click on it must not open the row. */
  stop?: boolean;
};

/** A table on desktop and stacked cards on mobile; the first column is the card's title. */
export function DataList<T>({
  rows,
  columns,
  rowKey,
  onRowClick,
  rowLabel,
  empty,
  loading = false,
  pageSize = 30,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  rowLabel?: (row: T) => string;
  empty: ReactNode;
  loading?: boolean;
  pageSize?: number;
}) {
  const [visibleLimit, setVisibleLimit] = useState(pageSize);
  if (loading) {
    return (
      <div className="space-y-3 p-5" aria-busy="true" aria-label="Loading">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }
  if (rows.length === 0) return <>{empty}</>;

  const [first, ...rest] = columns;
  if (!first) return null;

  const title = (row: T) =>
    onRowClick ? (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRowClick(row);
        }}
        aria-label={rowLabel ? rowLabel(row) : undefined}
        className="block w-full min-w-0 rounded-md text-left"
      >
        {first.cell(row)}
      </button>
    ) : (
      first.cell(row)
    );

  const visibleRows = rows.slice(0, visibleLimit);

  return (
    <>
      <table className="hidden w-full text-sm md:table">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            {columns.map((c) => (
              <th key={c.header} className={cn("px-5 py-3 font-medium", c.align === "right" && "text-right")}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {visibleRows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn(onRowClick && "cursor-pointer hover:bg-secondary/60")}
            >
              <td className="px-5 py-3.5">{title(row)}</td>
              {rest.map((c) => (
                <td
                  key={c.header}
                  onClick={c.stop ? (e) => e.stopPropagation() : undefined}
                  className={cn("px-5 py-3.5", c.align === "right" && "text-right")}
                >
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="divide-y divide-border md:hidden">
        {visibleRows.map((row) => (
          <li key={rowKey(row)} className="p-4 text-sm">
            {title(row)}
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
              {rest.map((c) => (
                <div key={c.header} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{c.header}</dt>
                  <dd className="mt-1">{c.cell(row)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
      {rows.length > visibleRows.length ? (
        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
          <span>
            Showing {visibleRows.length} of {rows.length}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setVisibleLimit((n) => n + pageSize)}
          >
            Load more
          </Button>
        </div>
      ) : null}
    </>
  );
}
