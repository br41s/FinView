"use client";

import { useEffect } from "react";
import Link from "next/link";

import { PRIMARY_ACTION, SECONDARY_ACTION, StatusPage } from "@/components/StatusPage";

export default function ErrorPage({
  error,
  reset,
}: Readonly<{ error: Error & { digest?: string }; reset: () => void }>) {
  useEffect(() => {
    console.error("Unhandled page error:", error);
  }, [error]);

  return (
    <StatusPage
      title="Algo ha fallado al mostrar la página"
      message="Tus datos no se han perdido. Vuelve a intentarlo y, si se repite, recarga la página."
    >
      <button type="button" onClick={reset} className={PRIMARY_ACTION}>
        Reintentar
      </button>
      <Link href="/dashboard" className={SECONDARY_ACTION}>
        Ir al dashboard
      </Link>
    </StatusPage>
  );
}
