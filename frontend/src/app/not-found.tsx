import type { Metadata } from "next";
import Link from "next/link";

import { PRIMARY_ACTION, SECONDARY_ACTION, StatusPage } from "@/components/StatusPage";

export const metadata: Metadata = { title: "Página no encontrada — FinView" };

export default function NotFound() {
  return (
    <StatusPage
      title="Esta página no existe"
      message="Puede que el enlace sea antiguo o que la dirección tenga una errata."
    >
      <Link href="/dashboard" className={PRIMARY_ACTION}>
        Ir al dashboard
      </Link>
      <Link href="/" className={SECONDARY_ACTION}>
        Página de inicio
      </Link>
    </StatusPage>
  );
}
