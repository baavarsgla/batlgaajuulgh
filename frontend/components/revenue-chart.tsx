"use client";

import { useMemo } from "react";
import type { HistoryRecord } from "./types";
import styles from "./revenue-chart.module.css";

interface RevenueChartProps {
  records: HistoryRecord[];
  carriedAmount?: number;
}

interface RevenuePoint {
  key: string;
  label: string;
  fullLabel: string;
  count: number;
  income: number;
}

const CHART_WIDTH = 1000;
const CHART_HEIGHT = 330;
const PADDING = { top: 34, right: 28, bottom: 52, left: 58 };

function formatMoney(value: number) {
  return `${new Intl.NumberFormat("mn-MN").format(value)}₮`;
}

function buildSmoothPath(points: Array<{ x: number; y: number }>) {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  return points.reduce((path, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`;

    const previous = points[index - 1];
    const controlX = (previous.x + point.x) / 2;
    return `${path} C ${controlX} ${previous.y}, ${controlX} ${point.y}, ${point.x} ${point.y}`;
  }, "");
}

export function RevenueChart({ carriedAmount = 0, records }: RevenueChartProps) {
  const data = useMemo<RevenuePoint[]>(() => {
    const formatter = new Intl.DateTimeFormat("mn-MN", {
      month: "2-digit",
      day: "2-digit",
    });
    const weekdayFormatter = new Intl.DateTimeFormat("mn-MN", {
      weekday: "short",
    });
    const today = new Date();

    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(today);
      date.setHours(0, 0, 0, 0);
      date.setDate(today.getDate() - (6 - index));
      const nextDate = new Date(date);
      nextDate.setDate(date.getDate() + 1);

      const count = records.filter((record) => {
        if (record.status !== "VERIFIED" || !record.verifiedAt) return false;
        const verifiedAt = new Date(record.verifiedAt);
        return verifiedAt >= date && verifiedAt < nextDate;
      }).length;
      const isToday = date.toDateString() === today.toDateString();

      return {
        key: date.toISOString(),
        label: weekdayFormatter.format(date).replace(".", ""),
        fullLabel: formatter.format(date),
        count,
        income: count * 40 + (isToday ? carriedAmount : 0),
      };
    });
  }, [carriedAmount, records]);

  const totalIncome = data.reduce((total, point) => total + point.income, 0);
  const totalVerifications = data.reduce(
    (total, point) => total + point.count,
    0,
  );
  const bestPoint = data.reduce(
    (best, point) => (point.income > best.income ? point : best),
    data[0],
  );
  const maxIncome = Math.max(40, ...data.map((point) => point.income));
  const plotWidth = CHART_WIDTH - PADDING.left - PADDING.right;
  const plotHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom;

  const points = data.map((point, index) => ({
    ...point,
    x: PADDING.left + (plotWidth / (data.length - 1)) * index,
    y:
      PADDING.top +
      plotHeight -
      (point.income / maxIncome) * (plotHeight * 0.86),
  }));

  const linePath = buildSmoothPath(points);
  const areaPath = `${linePath} L ${points.at(-1)?.x} ${
    PADDING.top + plotHeight
  } L ${points[0].x} ${PADDING.top + plotHeight} Z`;
  const gridValues = [1, 0.75, 0.5, 0.25, 0];

  return (
    <section className={styles.card}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>СҮҮЛИЙН 7 ХОНОГ</p>
        </div>

        <div className={styles.summary}>
          <div className={styles.metric}>
            <small>7 ХОНОГИЙН ОРЛОГО</small>
            <strong>{formatMoney(totalIncome)}</strong>
          </div>
          <div className={styles.metric}>
            <small>ХАМГИЙН ӨНДӨР ӨДӨР</small>
            <strong>
              {bestPoint.income > 0
                ? `${bestPoint.label} · ${formatMoney(bestPoint.income)}`
                : "—"}
            </strong>
          </div>
        </div>
      </header>

      <div className={styles.chartShell}>
        <span className={styles.scanLine} aria-hidden="true" />
        <svg
          className={styles.chart}
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          role="img"
          aria-label="Сүүлийн долоон өдрийн орлогын график"
        >
          <defs>
            <linearGradient
              id="revenueAreaGradient"
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.24" />
              <stop offset="60%" stopColor="#9fffc1" stopOpacity="0.07" />
              <stop offset="100%" stopColor="#9fffc1" stopOpacity="0" />
            </linearGradient>
            <linearGradient
              id="revenueLineGradient"
              x1="0"
              y1="0"
              x2="1"
              y2="0"
            >
              <stop offset="0%" stopColor="#666d69" />
              <stop offset="45%" stopColor="#f5f7f6" />
              <stop offset="100%" stopColor="#b9ffd0" />
            </linearGradient>
            <linearGradient
              id="revenueBarGradient"
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.5" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>
          </defs>

          {gridValues.map((ratio) => {
            const y = PADDING.top + plotHeight * (1 - ratio);
            return (
              <g key={ratio}>
                <line
                  className={styles.gridLine}
                  x1={PADDING.left}
                  x2={CHART_WIDTH - PADDING.right}
                  y1={y}
                  y2={y}
                />
                <text className={styles.axisText} x={0} y={y + 4}>
                  {formatMoney(Math.round(maxIncome * ratio))}
                </text>
              </g>
            );
          })}

          {points.map((point) => (
            <line
              key={`vertical-${point.key}`}
              className={styles.verticalLine}
              x1={point.x}
              x2={point.x}
              y1={PADDING.top}
              y2={PADDING.top + plotHeight}
            />
          ))}

          <line
            className={styles.baseline}
            x1={PADDING.left}
            x2={CHART_WIDTH - PADDING.right}
            y1={PADDING.top + plotHeight}
            y2={PADDING.top + plotHeight}
          />

          {points.map((point) => {
            const barHeight = PADDING.top + plotHeight - point.y;
            return (
              <rect
                key={`bar-${point.key}`}
                className={styles.bar}
                x={point.x - 18}
                y={point.y}
                width={36}
                height={Math.max(2, barHeight)}
                rx={18}
              />
            );
          })}

          <path className={styles.area} d={areaPath} />
          <path className={styles.lineGlow} d={linePath} />
          <path className={styles.line} d={linePath} />

          {points.map((point) => (
            <g
              className={styles.pointGroup}
              key={point.key}
              tabIndex={0}
              aria-label={`${point.fullLabel}: ${point.count} баталгаажуулалт, ${formatMoney(point.income)}`}
            >
              <title>
                {point.fullLabel}: {point.count} баталгаажуулалт ·{" "}
                {formatMoney(point.income)}
              </title>
              <circle
                className={styles.pointHalo}
                cx={point.x}
                cy={point.y}
                r={13}
              />
              <circle
                className={styles.point}
                cx={point.x}
                cy={point.y}
                r={6}
              />
              <text
                className={styles.valueText}
                x={point.x}
                y={Math.max(18, point.y - 20)}
                textAnchor="middle"
              >
                {point.income > 0 ? formatMoney(point.income) : ""}
              </text>
              <text
                className={styles.axisText}
                x={point.x}
                y={CHART_HEIGHT - 24}
                textAnchor="middle"
              >
                {point.label}
              </text>
              <text
                className={styles.axisText}
                x={point.x}
                y={CHART_HEIGHT - 9}
                textAnchor="middle"
                opacity="0.55"
              >
                {point.fullLabel}
              </text>
            </g>
          ))}
        </svg>
      </div>

      <footer className={styles.footer}>
        <span className={styles.live}>
          <span className={styles.liveDot} />
          Түүхийн мэдээллээс автоматаар шинэчлэгдэнэ
        </span>
        <span>
          {totalVerifications} баталгаажуулалт × 40₮
          {carriedAmount > 0 ? ` + ${formatMoney(carriedAmount)}` : ""}
        </span>
      </footer>
    </section>
  );
}
