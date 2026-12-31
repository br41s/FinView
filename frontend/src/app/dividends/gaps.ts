import type { TimelineGap } from "@/lib/dividends";

export const GAPS: Record<TimelineGap | "no_price" | "no_cost", string> = {
  no_price: "sin precio",
  no_cost: "coste desconocido",
  incomplete_ledger: "faltan operaciones",
  no_ticker: "sin cotización conocida",
  unread: "sin respuesta de Yahoo Finance",
  other_shares: "lo que pagaste no cuadra con el precio de ese día (quizá un split)",
  no_history: "faltan precios de cuando lo tenías",
};
