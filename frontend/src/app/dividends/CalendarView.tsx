"use client";

import { useState } from "react";
import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  type CalendarEvent,
  type DividendsOverview,
  type Mode,
  amountOf,
  calendarEvents,
  dayLabel,
  forecastMonths,
  monthWeeks,
  toIcs,
} from "@/lib/dividends";
import { cn } from "@/lib/utils";

import { Empty, PaymentRow } from "./SummaryView";
import { Section, eur } from "./ui";

const KIND = {
  pay: { label: "Pago", mark: "bg-(--chart-1)" },
  ex: { label: "Ex-dividendo", mark: "border-2 border-(--chart-1)" },
  earnings: { label: "Resultados", mark: "rotate-45 rounded-none bg-(--fv-success)" },
} as const;

const Mark = ({ kind }: { kind: CalendarEvent["kind"] }) => (
  <span aria-hidden className={cn("inline-block h-2 w-2 shrink-0 rounded-full", KIND[kind].mark)} />
);

const WEEKDAYS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const SHOWN = 3;

function save(events: CalendarEvent[]) {
  const url = URL.createObjectURL(
    new Blob([toIcs(events, new Date().toISOString())], { type: "text/calendar" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "dividendos-finview.ics";
  a.click();
  URL.revokeObjectURL(url);
}

export function CalendarView({ data, mode }: Readonly<{ data: DividendsOverview; mode: Mode }>) {
  const months = forecastMonths(data.today);
  const [index, setIndex] = useState(0);
  const month = months[index];
  const events = calendarEvents(data);
  const ofMonth = events.filter((e) => e.day.startsWith(month));
  const byDay = new Map<string, CalendarEvent[]>();
  for (const e of ofMonth) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);
  const payments = ofMonth.filter((e) => e.kind === "pay");
  const total = payments.reduce((sum, e) => sum + (e.dividend ? amountOf(e.dividend, mode) : 0), 0);
  const others = ofMonth.filter((e) => e.kind !== "pay");
  const name = new Date(`${month}-15T12:00:00`).toLocaleDateString("es-ES", {
    month: "long",
    year: "numeric",
  });

  return (
    <div className="space-y-6">
      <Section
        title={name.charAt(0).toUpperCase() + name.slice(1)}
        description={
          <>
            Cobros previstos este mes: <span className="fv-sensitive">{eur(total)}</span>
          </>
        }
        actions={
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" disabled={events.length === 0} onClick={() => save(events)}>
              <CalendarPlus /> Exportar
            </Button>
            <Button variant="outline" size="icon-sm" aria-label="Mes anterior" disabled={index === 0} onClick={() => setIndex(index - 1)}>
              <ChevronLeft />
            </Button>
            <Button variant="outline" size="icon-sm" aria-label="Mes siguiente" disabled={index === months.length - 1} onClick={() => setIndex(index + 1)}>
              <ChevronRight />
            </Button>
          </div>
        }
      >
        <table className="w-full table-fixed border-collapse text-xs">
          <thead>
            <tr>
              {WEEKDAYS.map((d) => (
                <th key={d} className="pb-1 text-center font-medium text-muted-foreground">
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {monthWeeks(month).map((week, w) => (
              <tr key={w}>
                {week.map((day, i) => {
                  const here = (day && byDay.get(day)) || [];
                  return (
                    <td key={i} className="h-12 border border-border p-1 align-top sm:h-24">
                      {day && (
                        <>
                          <span
                            className={cn(
                              "tabular-nums text-muted-foreground",
                              day === data.today && "font-bold text-foreground underline underline-offset-2",
                            )}
                          >
                            {Number(day.slice(8))}
                          </span>
                          {/* Names do not fit on a phone: marks here, the list below. */}
                          <span className="mt-0.5 flex flex-wrap gap-0.5 sm:hidden">
                            {here.slice(0, 4).map((e) => (
                              <Mark key={`${e.kind}-${e.isin}-${e.dividend?.ex_date}`} kind={e.kind} />
                            ))}
                          </span>
                          <ul className="mt-0.5 hidden space-y-0.5 sm:block">
                            {here.slice(0, SHOWN).map((e) => (
                              <li
                                key={`${e.kind}-${e.isin}-${e.dividend?.ex_date}`}
                                title={`${KIND[e.kind].label}: ${e.name}`}
                                className="flex items-center gap-1"
                              >
                                <Mark kind={e.kind} />
                                <span className="truncate">{e.name}</span>
                              </li>
                            ))}
                            {here.length > SHOWN && (
                              <li className="text-muted-foreground">y {here.length - SHOWN} más</li>
                            )}
                          </ul>
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
          {(["pay", "ex", "earnings"] as const).map((kind) => (
            <span key={kind} className="flex items-center gap-1.5">
              <Mark kind={kind} /> {KIND[kind].label}
            </span>
          ))}
        </div>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Pagos del mes">
          {payments.length > 0 ? (
            <ul className="divide-y">
              {payments.map(
                (e) =>
                  e.dividend && (
                    <PaymentRow key={`${e.isin}-${e.dividend.ex_date}`} dividend={e.dividend} mode={mode} />
                  ),
              )}
            </ul>
          ) : (
            <Empty>Ningún pago previsto este mes.</Empty>
          )}
        </Section>
        <Section title="Ex-dividendo y resultados">
          {others.length > 0 ? (
            <ul className="divide-y">
              {others.map((e) => (
                <li key={`${e.kind}-${e.isin}-${e.day}`} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <Mark kind={e.kind} />
                    <span className="truncate">{e.name}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {KIND[e.kind].label} · {dayLabel(e.day)}
                    {e.dividend?.status === "estimated" && " (estimado)"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Ninguna fecha este mes.</Empty>
          )}
        </Section>
      </div>
    </div>
  );
}
