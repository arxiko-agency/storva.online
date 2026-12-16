import { Area, Bar, CartesianGrid, Cell, ComposedChart, Pie, PieChart, ResponsiveContainer, XAxis, YAxis } from "recharts";

import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { inr, num } from "@/lib/format";

export type AnalyticsMetric = "Revenue" | "Orders" | "Visitors";
export type AnalyticsChartType = "Bar" | "Smooth area";

export function AnalyticsSeriesChart({
  data,
  metric,
  chartType,
}: {
  data: Array<Record<string, unknown>>;
  metric: AnalyticsMetric;
  chartType: AnalyticsChartType;
}) {
  return (
    <ChartContainer
      config={{
        [metric]: { label: metric, color: "var(--forest)" },
      }}
      className="mt-5 aspect-auto h-64 w-full"
    >
      <ComposedChart data={data} margin={{ left: 0, right: 8, top: 8, bottom: 4 }}>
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
        <YAxis tickLine={false} axisLine={false} width={48} tick={{ fontSize: 11 }} />
        <ChartTooltip
          content={
            <ChartTooltipContent
              className="bg-surface"
              formatter={(v) => (metric === "Revenue" ? inr(Number(v)) : num(Number(v)))}
            />
          }
        />
        {chartType === "Bar" ? (
          <Bar
            dataKey={metric}
            fill="var(--forest)"
            radius={[6, 6, 0, 0]}
            maxBarSize={48}
            isAnimationActive={false}
          />
        ) : (
          <Area
            type="monotone"
            dataKey={metric}
            stroke="var(--forest)"
            fill="var(--forest-soft)"
            strokeWidth={2}
            isAnimationActive={false}
          />
        )}
      </ComposedChart>
    </ChartContainer>
  );
}

export function AnalyticsPaymentPie({
  paymentMix,
}: {
  paymentMix: Array<{ name: string; value: number; color: string }>;
}) {
  return (
    <div className="mt-4 h-44 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={paymentMix}
            dataKey="value"
            nameKey="name"
            innerRadius={45}
            outerRadius={70}
            paddingAngle={3}
          >
            {paymentMix.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
