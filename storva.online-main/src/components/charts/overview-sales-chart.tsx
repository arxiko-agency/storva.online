import { Area, Bar, CartesianGrid, ComposedChart, XAxis, YAxis } from "recharts";

import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { inr, num } from "@/lib/format";

export type OverviewChartMetric = "revenue" | "orders" | "visitors";

function formatYAxisValue(metric: OverviewChartMetric, value: number): string {
  if (metric !== "revenue") return num(value);
  if (value >= 1000) return `${Math.round(value / 1000)}k`;
  return String(Math.round(value));
}

export function OverviewSalesChart({
  series,
  metric,
}: {
  series: Array<Record<string, unknown>>;
  metric: OverviewChartMetric;
}) {
  return (
    <ChartContainer
      config={{
        revenue: { label: "Revenue", color: "var(--forest)" },
        orders: { label: "Orders", color: "var(--forest)" },
        visitors: { label: "Visitors", color: "var(--forest)" },
      }}
      className="mt-5 h-64 w-full aspect-auto"
    >
      <ComposedChart data={series} margin={{ left: 0, right: 10, top: 8, bottom: 6 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          minTickGap={24}
          interval="preserveStartEnd"
          height={28}
          tick={{ fontSize: 11 }}
        />
        <YAxis
          width={44}
          tickLine={false}
          axisLine={false}
          tick={{ fontSize: 11 }}
          tickFormatter={(v) => formatYAxisValue(metric, Number(v))}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              className="bg-surface"
              formatter={(v, name) => (
                <span>
                  {String(name)}:{" "}
                  {metric === "revenue" ? inr(Number(v)) : num(Number(v))}
                </span>
              )}
            />
          }
        />
        {metric === "revenue" && (
          <Area
            dataKey="revenue"
            name="Revenue"
            type="monotone"
            stroke="var(--forest)"
            fill="var(--forest-soft)"
            strokeWidth={2}
            isAnimationActive={false}
          />
        )}
        {metric === "visitors" && (
          <Area
            dataKey="visitors"
            name="Visitors"
            type="monotone"
            stroke="var(--forest)"
            fill="var(--forest-soft)"
            strokeWidth={2}
            isAnimationActive={false}
          />
        )}
        {metric === "orders" && (
          <Bar
            dataKey="orders"
            name="Orders"
            fill="var(--forest-soft)"
            stroke="var(--forest)"
            radius={[3, 3, 0, 0]}
            isAnimationActive={false}
          />
        )}
      </ComposedChart>
    </ChartContainer>
  );
}
