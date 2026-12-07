'use client';

// DistributorStatementTab — pestaña «Estado de cuenta» de la ficha del distribuidor
// (Tesorería, 7-dic-2026).
//
// Etapa 1 = CONSULTA: lo que el sistema tiene registrado de esta persona —comisiones por
// periodo, bonos de inscripción y bono CEDEA— con su pago y su comprobante, y los totales por
// moneda (ganado, pagado, por pagar, apartado). Los pagos de eso se siguen registrando en las
// pantallas de Tesorería (hay un enlace en cada renglón).
//
// Etapas 2 y 3 = lo que el sistema NO tiene: «Movimientos manuales» (adeudo anterior, pago hecho
// por fuera, ajustes) y «Recibos libres» (timbrado libre). Las dos tarjetas salen cuando el
// servidor manda `capabilities`; lo que se puede hacer en ellas lo decide `statementAbilities`
// (función sin habilitar, timbrado apagado o sesión de solo consulta).
//
// La pestaña solo se monta para quien tiene el permiso de Tesorería y mientras está abierta
// (DistributorDetailTabs), así que la consulta no se dispara para nadie más.

import { ArrowPathIcon, BanknotesIcon } from '@heroicons/react/24/outline';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useDistributorStatement } from '@/hooks/useDistributorStatement';
import { kitBonusesWithoutAmountNote, statementErrorText, statementIsEmpty } from '@/lib/treasury/distributor-statement';
import { statementAbilities } from '@/lib/treasury/statement-movements';
import { treasuryErrorMessage } from '../treasury-error';
import { formatDateOnly, formatDateTime } from '../treasury-format';
import { StatementCedeaTable } from './StatementCedeaTable';
import { StatementCommissionsTable } from './StatementCommissionsTable';
import { StatementFreeReceiptsCard } from './StatementFreeReceiptsCard';
import { StatementKitBonusesTable } from './StatementKitBonusesTable';
import { StatementManualEntriesCard } from './StatementManualEntriesCard';
import { StatementSummary } from './StatementSummary';

interface DistributorStatementTabProps {
  customerId: string;
  /** false = no pedir nada (la pestaña no está a la vista o la sesión no tiene permiso). */
  enabled?: boolean;
}

function LoadingState() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Cargando el estado de cuenta" data-testid="statement-loading">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-64 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

export function DistributorStatementTab({ customerId, enabled = true }: DistributorStatementTabProps) {
  const { data, isLoading, isError, error, isFetching, refetch } = useDistributorStatement(customerId, {}, enabled);

  const status = (error as { response?: { status?: number } } | null)?.response?.status ?? null;
  const errorText = isError ? statementErrorText(status, treasuryErrorMessage(error, 'No se pudo cargar el estado de cuenta')) : '';
  // Qué deja hacer el servidor con los movimientos manuales y los recibos libres (etapas 2 y 3).
  const abilities = statementAbilities(data?.capabilities);

  return (
    <div className="space-y-6" data-testid="distributor-statement">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <BanknotesIcon className="h-5 w-5 text-primary" aria-hidden />
            Estado de cuenta
          </h2>
          <p className="text-sm text-muted-foreground">
            Lo que el sistema tiene registrado de este distribuidor: qué ganó, qué se le pagó y qué falta por pagar.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {data && <span className="text-xs text-muted-foreground">Consultado {formatDateTime(data.generatedAt)}</span>}
          <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={isFetching || !enabled}>
            <ArrowPathIcon className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} aria-hidden />
            Actualizar
          </Button>
        </div>
      </div>

      {isLoading && <LoadingState />}

      {isError && !isLoading && (
        <Alert variant="destructive" data-testid="statement-error">
          <AlertTitle>No se pudo cargar el estado de cuenta</AlertTitle>
          <AlertDescription>
            <p>{errorText}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => void refetch()} disabled={isFetching}>
              Reintentar
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {data && !isError && (
        <>
          <StatementSummary statement={data} />

          {statementIsEmpty(data) ? (
            <Card data-testid="statement-empty">
              <CardContent className="py-10 text-center">
                <p className="text-base font-medium text-foreground">Sin comisiones ni bonos registrados</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Este distribuidor todavía no tiene comisiones ni bonos de inscripción en el sistema
                  {data.bonusRange?.from && data.bonusRange?.to
                    ? ` (bonos buscados del ${formatDateOnly(data.bonusRange.from)} al ${formatDateOnly(data.bonusRange.to)}).`
                    : '.'}
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <CardTitle>Comisiones por periodo</CardTitle>
                  <CardDescription>
                    Una fila por periodo, de la más reciente a la más antigua. Los periodos hasta septiembre de 2026 vienen del sistema anterior.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <StatementCommissionsTable
                    rows={data.commissions ?? []}
                    customerNumber={data.customer.customerNumber}
                    freeReceipts={data.freeReceipts}
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Bonos de inscripción</CardTitle>
                  <CardDescription>
                    {data.bonusRange?.from && data.bonusRange?.to
                      ? `Kits comprados del ${formatDateOnly(data.bonusRange.from)} al ${formatDateOnly(data.bonusRange.to)}. `
                      : ''}
                    Mientras están por pagar se agrupan por semana (lunes a domingo); ya pagados, por depósito. Abre un renglón para ver a los inscritos.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <StatementKitBonusesTable
                    groups={data.kitBonuses ?? []}
                    customerNumber={data.customer.customerNumber}
                    freeReceipts={data.freeReceipts}
                  />
                  {kitBonusesWithoutAmountNote(data.kitBonusesWithoutAmount) && (
                    <p className="mt-3 text-xs text-muted-foreground">{kitBonusesWithoutAmountNote(data.kitBonusesWithoutAmount)}</p>
                  )}
                </CardContent>
              </Card>

              {(data.cedeaBonuses ?? []).length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Bono CEDEA</CardTitle>
                    <CardDescription>Pagos del bono mensual de su CEDEA que Tesorería ya registró.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <StatementCedeaTable rows={data.cedeaBonuses} />
                  </CardContent>
                </Card>
              )}
            </>
          )}

          {abilities.available && (
            <>
              <StatementManualEntriesCard customerId={customerId} statement={data} abilities={abilities} />
              <StatementFreeReceiptsCard customerId={customerId} statement={data} abilities={abilities} />
            </>
          )}

          {!statementIsEmpty(data) && (
            <p className="text-xs text-muted-foreground" data-testid="statement-footnote">
              {abilities.canWriteEntries
                ? 'Los pagos y los recibos de las comisiones y los bonos que el sistema ya tiene se registran en Tesorería › Comisiones y en Tesorería › Bono de inscripción (el enlace «Tesorería» de cada renglón abre la pantalla ya filtrada). Aquí se captura lo que el sistema no tiene: adeudos anteriores, pagos hechos por fuera, ajustes y recibos libres.'
                : 'Aquí solo se consulta. Los pagos y los recibos se registran en Tesorería › Comisiones y en Tesorería › Bono de inscripción (el enlace «Tesorería» de cada renglón abre la pantalla ya filtrada).'}
            </p>
          )}
        </>
      )}
    </div>
  );
}

export default DistributorStatementTab;
