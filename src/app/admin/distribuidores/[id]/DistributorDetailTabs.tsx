'use client';

// DistributorDetailTabs — barra de pestañas y contenido de la ficha del
// distribuidor (contrato §5.7): "Perfil" (contenido existente), "Datos de pago"
// (PaymentReadinessReview compartido con la bandeja de Validación de datos) y
// «Estado de cuenta» (`?tab=estado-cuenta`, 7-dic-2026: lo ganado, lo pagado y lo
// que falta por pagar; SOLO la ve quien tiene el permiso de Tesorería
// commissions:validate; para los demás la pestaña no existe y su consulta no se
// dispara, ni con el enlace directo, que cae en Perfil).
// La pestaña vive en la URL (`?tab=datos-pago`) para enlazar desde la bandeja y
// el índice de Tesorería.
// "Red" es la cuarta pestaña de la barra pero su contenido vive en
// /admin/distribuidores/[id]/red (sus filtros usan la URL con su propio `tab`);
// esa página monta el mismo encabezado y la misma barra (DistributorFichaHeader
// + DistributorFichaNav), así que al entrar no se pierden las pestañas.

import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useQueryFilters } from '@/hooks/useQueryFilters';
import { PaymentReadinessReview } from '@/components/admin/treasury/readiness';
import { DistributorStatementTab } from '@/components/admin/treasury/statement';
import { canSeeStatement } from '@/lib/treasury/distributor-statement';
import { useAppSelector } from '@/store/hooks';
import { selectUserPermissions, selectUserRoles } from '@/store/slices/authSlice';
import { DistributorFichaNav } from './DistributorFichaNav';
import { STATEMENT_TAB, resolveInPageTab } from './ficha-nav';

/** Estable a propósito: useQueryFilters recrea get/setParams si `defaults` cambia de identidad. */
const QUERY_DEFAULTS: Record<string, string> = { tab: 'perfil' };

interface DistributorDetailTabsProps {
  customerId: string;
  /** Solo los distribuidores tienen pestañas (datos para pago de comisiones, estado de cuenta y red). */
  isDistributor: boolean;
  profile: ReactNode;
}

/** Contenedor del contenido de la ficha: todo el ancho con la separación lateral del admin. */
function FichaContent({ children }: { children: ReactNode }) {
  return <div className="px-4 py-8 sm:px-6 lg:px-8">{children}</div>;
}

export function DistributorDetailTabs(props: DistributorDetailTabsProps) {
  if (!props.isDistributor) return <FichaContent>{props.profile}</FichaContent>;
  return (
    <Suspense
      fallback={
        <>
          <DistributorFichaNav customerId={props.customerId} active="perfil" />
          <FichaContent>{props.profile}</FichaContent>
        </>
      }
    >
      <DistributorDetailTabsInner {...props} />
    </Suspense>
  );
}

function DistributorDetailTabsInner({ customerId, profile }: DistributorDetailTabsProps) {
  const { get, setParams } = useQueryFilters(QUERY_DEFAULTS);
  const permissions = useAppSelector(selectUserPermissions);
  const roles = useAppSelector(selectUserRoles);
  // Sin el permiso de Tesorería la pestaña no existe: el enlace directo cae en Perfil.
  const active = resolveInPageTab(get('tab'), canSeeStatement(permissions, roles));

  return (
    <>
      <DistributorFichaNav customerId={customerId} active={active} onSelectInPage={(tab) => setParams({ tab })} />
      <FichaContent>
        {active === 'perfil' && profile}
        {active === 'datos-pago' && (
          <>
            <div className="mb-3 flex justify-end">
              <Button variant="outline" size="sm" asChild>
                <Link href={`/admin/tesoreria/validacion-datos?review=${encodeURIComponent(customerId)}`}>
                  Abrir en la bandeja de validación
                </Link>
              </Button>
            </div>
            <PaymentReadinessReview key={customerId} customerId={customerId} hideProfileLink />
          </>
        )}
        {/* Solo se monta (y solo entonces consulta) con la pestaña abierta. */}
        {active === STATEMENT_TAB && <DistributorStatementTab key={customerId} customerId={customerId} />}
      </FichaContent>
    </>
  );
}
