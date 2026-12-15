
import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useTheme } from '../../context/ThemeContext';

type Period =
  | 'Today'
  | 'This Week'
  | 'This Month'
  | 'Select Date';

interface SalesRow {
  id: string;
  created_at: string;
  total: number | string;
}

const DAY = 86_400_000;
const OFFSET = 330 * 60_000;

function sriLankaToday(): string {
  return new Date(Date.now() + OFFSET)
    .toISOString()
    .slice(0, 10);
}

function dateLabel(value: string): string {
  return new Date(
    `${value}T00:00:00+05:30`,
  ).toLocaleDateString('en-GB', {
    timeZone: 'Asia/Colombo',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const SalesOverviewChart: React.FC<{
  currency: string;
  refreshKey?: unknown;
}> = ({ currency }) => {
  const { orders } = useApp();
  const { theme } = useTheme();

  const dark = theme === 'dark';

  const [period, setPeriod] =
    useState<Period>('This Week');

  const [selectedDate, setSelectedDate] =
    useState(sriLankaToday);

  const today = sriLankaToday();

  // Restaurant colour palette

  const palette = {
    primary: dark ? '#C7464D' : '#900910',
    primaryHover: dark ? '#E05C63' : '#71070C',
    gold: dark ? '#E4BC70' : '#C49A45',
    foreground: dark ? '#F5EDE3' : '#29201D',
    muted: dark ? '#BCAFA4' : '#82766B',
    border: dark ? '#493A34' : '#E9E0D5',
    card: dark ? '#211A18' : '#FFFFFF',
    control: dark ? '#302420' : '#FAF7F2',
    grid: dark ? '#3D302B' : '#F0E9E0',
    empty: dark ? '#302420' : '#FAF7F2',
  };

  // Calculate the selected sales period

  const range = useMemo(() => {
    const date =
      period === 'Select Date'
        ? selectedDate
        : today;

    const midnight = new Date(
      `${date}T00:00:00Z`,
    );

    let start = midnight.getTime();
    let count = 24;
    let step = 60 * 60_000;

    let labels = Array.from(
      { length: 24 },
      (_, hour) =>
        `${String(hour).padStart(2, '0')}:00`,
    );

    if (period === 'This Week') {
      const mondayOffset =
        (midnight.getUTCDay() + 6) % 7;

      start -= mondayOffset * DAY;
      count = 7;
      step = DAY;

      labels = [
        'Mon',
        'Tue',
        'Wed',
        'Thu',
        'Fri',
        'Sat',
        'Sun',
      ];
    } else if (period === 'This Month') {
      start = Date.UTC(
        midnight.getUTCFullYear(),
        midnight.getUTCMonth(),
        1,
      );

      count = new Date(
        Date.UTC(
          midnight.getUTCFullYear(),
          midnight.getUTCMonth() + 1,
          0,
        ),
      ).getUTCDate();

      step = DAY;

      labels = Array.from(
        { length: count },
        (_, index) => String(index + 1),
      );
    }

    // Convert Sri Lankan time boundaries to UTC.

    const from = start - OFFSET;
    const to = from + count * step;

    return {
      from,
      to,
      count,
      step,
      labels,

      startDate: new Date(start)
        .toISOString()
        .slice(0, 10),

      endDate: new Date(
        start + count * step - DAY,
      )
        .toISOString()
        .slice(0, 10),
    };
  }, [period, selectedDate, today]);

  // Include only completed and paid orders.

  const rows = useMemo<SalesRow[]>(() => {
    return orders
      .filter((order) => {
        if (
          order.status !== 'Completed' ||
          order.paymentStatus !== 'Paid'
        ) {
          return false;
        }

        const timestamp = new Date(
          order.createdAt,
        ).getTime();

        return (
          timestamp >= range.from &&
          timestamp < range.to
        );
      })
      .map((order) => ({
        id: order.id,
        created_at: order.createdAt,
        total: order.total,
      }));
  }, [orders, range]);

  // Calculate hourly or daily sales.

  const totals = useMemo(() => {
    const values = Array<number>(
      range.count,
    ).fill(0);

    for (const row of rows) {
      const index = Math.floor(
        (
          new Date(row.created_at).getTime() -
          range.from
        ) / range.step,
      );

      const amount = Number(row.total);

      if (
        index >= 0 &&
        index < values.length &&
        Number.isFinite(amount)
      ) {
        values[index] += amount;
      }
    }

    return values;
  }, [rows, range]);

  const total = totals.reduce(
    (sum, value) => sum + value,
    0,
  );

  const maximum = Math.max(...totals, 1);

  const highestSales = Math.max(...totals, 0);

  const money = (value: number) =>
    `${currency} ${value.toLocaleString('en-GB', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const controlStyle: React.CSSProperties = {
    backgroundColor: palette.control,
    color: palette.foreground,
    border: `1px solid ${palette.border}`,
    colorScheme: dark ? 'dark' : 'light',
    borderRadius: 10,
    padding: '8px 12px',
    fontSize: 12,
    fontWeight: 600,
    minHeight: 38,
  };

  return (
    <div
      className="lg:col-span-2 rounded-2xl p-5 shadow-2xs"
      style={{
        backgroundColor: palette.card,
        border: `1px solid ${palette.border}`,
        minWidth: 0,
      }}
    >
      {/* Chart header */}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3
            className="font-extrabold text-sm font-serif"
            style={{
              color: palette.foreground,
            }}
          >
            Sales Overview
          </h3>

          <p
            className="text-xs mt-1"
            style={{
              color: palette.muted,
            }}
          >
            {dateLabel(range.startDate)}

            {range.startDate !== range.endDate &&
              ` – ${dateLabel(range.endDate)}`}
          </p>
        </div>

        {/* Period filters */}

        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Sales period"
            value={period}
            onChange={(event) =>
              setPeriod(
                event.target.value as Period,
              )
            }
            style={controlStyle}
            className="cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#900910]/20"
          >
            <option value="Today">
              Today
            </option>

            <option value="This Week">
              This Week
            </option>

            <option value="This Month">
              This Month
            </option>

            <option value="Select Date">
              Select Date
            </option>
          </select>

          {period === 'Select Date' && (
            <input
              type="date"
              aria-label="Select sales date"
              value={selectedDate}
              max={today}
              onChange={(event) => {
                if (
                  event.target.value &&
                  event.target.value <= today
                ) {
                  setSelectedDate(
                    event.target.value,
                  );
                }
              }}
              style={controlStyle}
              className="focus:outline-none focus:ring-2 focus:ring-[#900910]/20"
            />
          )}
        </div>
      </div>

      {/* Total sales */}

      <div className="mt-5 mb-3">
        <p
          className="text-[11px] font-semibold mb-1"
          style={{
            color: palette.muted,
          }}
        >
          Total Completed Sales
        </p>

        <strong
          className="text-2xl font-black tracking-tight"
          style={{
            color: palette.primary,
          }}
        >
          {money(total)}
        </strong>

        <p
          className="text-[11px] mt-1"
          style={{
            color: palette.muted,
          }}
        >
          {rows.length} completed and paid orders
        </p>
      </div>

      {/* Empty state */}

      {rows.length === 0 && (
        <div
          className="rounded-xl px-4 py-3 mt-3 text-xs font-medium"
          style={{
            backgroundColor: palette.empty,
            border: `1px dashed ${palette.border}`,
            color: palette.muted,
          }}
        >
          No completed and paid sales for this
          period.
        </div>
      )}

      {/* Sales bar chart */}

      <div
        className="overflow-x-auto mt-5 pb-2"
        aria-label="Restaurant sales bar chart"
      >
        <div
          style={{
            display: 'flex',
            gap: 10,
            minWidth: range.count * 48,
          }}
        >
          {totals.map((value, index) => {
            const isHighest =
              value > 0 &&
              value === highestSales;

            return (
              <div
                key={index}
                style={{
                  flex: 1,
                  minWidth: 38,
                }}
              >
                <div
                  style={{
                    height: 200,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'flex-end',
                    alignItems: 'center',

                    borderBottom:
                      `1px solid ${palette.border}`,

                    backgroundImage:
                      `linear-gradient(to top, ${palette.grid} 1px, transparent 1px)`,

                    backgroundSize: '100% 25%',
                  }}
                >
                  <span
                    style={{
                      color: palette.muted,
                      fontSize: 10,
                      fontWeight: 600,
                      marginBottom: 6,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {value.toLocaleString(
                      'en-GB',
                      {
                        maximumFractionDigits: 2,
                      },
                    )}
                  </span>

                  <div
                    title={`${range.labels[index]}: ${money(value)}`}
                    aria-label={`${range.labels[index]}: ${money(value)}`}
                    className="transition-all duration-200 hover:opacity-80"
                    style={{
                      width: '72%',
                      maxWidth: 46,

                      height:
                        value > 0
                          ? Math.max(
                              3,
                              (value / maximum) *
                                165,
                            )
                          : 0,

                      background: isHighest
                        ? `linear-gradient(180deg, ${palette.gold}, ${dark ? '#B78B40' : '#A77C2C'})`
                        : `linear-gradient(180deg, ${palette.primary}, ${palette.primaryHover})`,

                      borderRadius:
                        '6px 6px 0 0',
                    }}
                  />
                </div>

                {/* X-axis label */}

                <div
                  style={{
                    color: palette.muted,
                    textAlign: 'center',
                    fontSize: 10,
                    fontWeight: 600,
                    marginTop: 10,
                  }}
                >
                  {range.labels[index]}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Chart legend */}

      <div
        className="flex flex-wrap items-center gap-4 mt-4 pt-3"
        style={{
          borderTop:
            `1px solid ${palette.border}`,
        }}
      >
        <div className="flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-sm"
            style={{
              backgroundColor: palette.primary,
            }}
          />

          <span
            className="text-[10px] font-medium"
            style={{
              color: palette.muted,
            }}
          >
            Completed Sales
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-sm"
            style={{
              backgroundColor: palette.gold,
            }}
          />

          <span
            className="text-[10px] font-medium"
            style={{
              color: palette.muted,
            }}
          >
            Highest Sales
          </span>
        </div>
      </div>

      {/* Chart footer */}

      <p
        className="text-[10px] mt-3"
        style={{
          color: palette.muted,
        }}
      >
        {currency} · Sri Lanka time ·{' '}

        {range.count === 24
          ? 'Hourly sales'
          : 'Daily sales'}

        {range.count > 7 &&
          ' · Scroll horizontally to view all sales.'}
      </p>
    </div>
  );
};
