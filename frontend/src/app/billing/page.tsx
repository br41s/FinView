"use client";

import { Suspense, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, CreditCard, ExternalLink, Sparkles } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { Skeleton } from "@/components/ui/skeleton";
import { AccountDataRights } from "@/components/AccountDataRights";

interface Subscription {
  tier: string;
  status: string | null;
  label: string;
  max_accounts: number;
  max_imports_per_month: number;
  /** Null when the server could not count usage; render the limit alone. */
  imports_this_month: number | null;
  current_period_end: string | null;
  has_stripe_subscription: boolean;
}

const tierBadgeColor: Record<string, string> = {
  FREE: "bg-secondary text-secondary-foreground",
  PRO: "bg-primary text-primary-foreground",
  UNLIMITED: "bg-foreground text-background",
};

export default function BillingPage() {
  return (
    <Suspense fallback={<BillingSkeleton />}>
      <BillingContent />
    </Suspense>
  );
}

/** The page's shape while the plan loads: its title, the plan card and the account card. */
function BillingSkeleton() {
  return (
    <div role="status" aria-label="Cargando facturación" className="mx-auto max-w-2xl p-6">
      <h1 className="text-3xl font-bold mb-6">Facturación</h1>
      <Card className="mb-6">
        <CardHeader className="flex flex-row items-center justify-between">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-5 w-12" />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
          <Skeleton className="h-8 w-40" />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-20" />
        </CardHeader>
        <CardContent className="space-y-2">
          <Skeleton className="h-5" />
          <Skeleton className="h-5" />
          <Skeleton className="h-7 w-44" />
        </CardContent>
      </Card>
    </div>
  );
}

function BillingContent() {
  const { data: session } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const success = searchParams.get("success");
  const canceled = searchParams.get("canceled");

  const [sub, setSub] = useState<Subscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [portalLoading, setPortalLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    api.billing
      .subscription()
      .then((data) => setSub(data as Subscription))
      .catch(() => {
        setError("No se pudo cargar la información de tu suscripción.");
      })
      .finally(() => setLoading(false));
  }, [retryKey]);

  async function handlePortal() {
    setPortalLoading(true);
    try {
      const { url } = await api.billing.portal();
      window.location.href = url;
    } catch {
      setPortalLoading(false);
    }
  }

  if (loading) return <BillingSkeleton />;

  if (error) {
    return (
      <div className="fv-enter flex min-h-screen flex-col items-center justify-center gap-4 text-center">
        <AlertCircle className="h-8 w-8 text-destructive" />
        <p className="text-sm text-muted-foreground">{error}</p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setError(null);
            setRetryKey((k) => k + 1);
          }}
        >
          Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl p-6">
      <h1 className="text-3xl font-bold mb-6">Facturación</h1>

      {/* The title is already there under the skeleton; only what loaded arrives. */}
      <div className="fv-stagger">
        {success && (
          <div className="mb-6 rounded-lg border p-4 text-sm" style={{ background: 'rgba(107,122,58,0.08)', borderColor: 'rgba(107,122,58,0.25)', color: 'var(--fv-success,#6B7A3A)' }}>
            ¡Tu suscripción se ha activado correctamente!
          </div>
        )}

        {canceled && (
          <div className="mb-6 rounded-lg border p-4 text-sm" style={{ background: 'rgba(154,107,31,0.08)', borderColor: 'rgba(154,107,31,0.25)', color: 'var(--fv-ochre,#9A6B1F)' }}>
            El pago fue cancelado. Tu plan no ha cambiado.
          </div>
        )}

        {/* Current plan card */}
        <Card className="mb-6">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-5 w-5" />
              Tu plan
            </CardTitle>
            <Badge className={tierBadgeColor[sub?.tier || "FREE"]}>
              {sub?.label || "Free"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-muted-foreground">Cuentas de broker</p>
                <p className="font-medium">Máx. {sub?.max_accounts || 2}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Importaciones/mes</p>
                <p className="font-medium">
                  {typeof sub?.imports_this_month === "number"
                    ? `${sub.imports_this_month} / ${sub.max_imports_per_month}`
                    : `Máx. ${sub?.max_imports_per_month || 5}`}
                </p>
                {typeof sub?.imports_this_month === "number" &&
                  sub.imports_this_month >= sub.max_imports_per_month && (
                    <p className="text-xs text-destructive mt-0.5">
                      Límite alcanzado este mes
                    </p>
                  )}
              </div>
              {sub?.status && (
                <div>
                  <p className="text-muted-foreground">Estado</p>
                  <p className="font-medium capitalize">
                    {sub.status.toLowerCase().replace("_", " ")}
                  </p>
                </div>
              )}
              {sub?.current_period_end && (
                <div>
                  <p className="text-muted-foreground">Próxima renovación</p>
                  <p className="font-medium">
                    {new Date(sub.current_period_end).toLocaleDateString("es-ES")}
                  </p>
                </div>
              )}
            </div>

            <div className="flex gap-3 pt-2">
              {sub?.has_stripe_subscription ? (
                <Button
                  onClick={handlePortal}
                  disabled={portalLoading}
                  variant="outline"
                >
                  <ExternalLink className="mr-2 h-4 w-4" />
                  {portalLoading ? "Redirigiendo..." : "Gestionar suscripción"}
                </Button>
              ) : (
                <Button onClick={() => router.push("/pricing")}>
                  <Sparkles className="mr-2 h-4 w-4" />
                  Mejorar plan
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Account info card */}
        <Card>
          <CardHeader>
            <CardTitle>Cuenta</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Email</span>
              <span>{session?.user?.email}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Nombre</span>
              <span>{session?.user?.name}</span>
            </div>
            <AccountDataRights />
          </CardContent>
        </Card>

        <Button variant="ghost" className="mt-6" onClick={() => router.push("/dashboard")}>
          Volver al dashboard
        </Button>
      </div>
    </div>
  );
}
