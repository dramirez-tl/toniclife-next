'use client';

// DistributorFichaNav — la barra de pestañas de la ficha del distribuidor:
// Perfil · Datos de pago · Estado de cuenta · Red. Va pegada al encabezado
// (DistributorFichaHeader) y la montan la ficha y la página de la red, para que
// al entrar a «Red» no desaparezcan las pestañas ni el encabezado.
//
// Cada pestaña es un enlace de verdad (se puede abrir en otra pestaña del
// navegador). En la ficha, las pestañas cuyo contenido vive ahí cambian sin
// navegar (`onSelectInPage`); «Red» y, desde la red, las demás, cambian de ruta.
// «Estado de cuenta» solo existe para quien tiene el permiso de Tesorería.

import type { ComponentType, MouseEvent, SVGProps } from 'react';
import Link from 'next/link';
import { BanknotesIcon, ShieldCheckIcon, UserIcon, UsersIcon } from '@heroicons/react/24/outline';
import { cn } from '@/lib/utils';
import { canSeeStatement } from '@/lib/treasury/distributor-statement';
import { useAppSelector } from '@/store/hooks';
import { selectUserPermissions, selectUserRoles } from '@/store/slices/authSlice';
import { fichaNavAction, fichaNavItems, type FichaTab, type InPageTab } from './ficha-nav';

const ICONS: Record<FichaTab, ComponentType<SVGProps<SVGSVGElement>>> = {
  perfil: UserIcon,
  'datos-pago': ShieldCheckIcon,
  'estado-cuenta': BanknotesIcon,
  red: UsersIcon,
};

interface DistributorFichaNavProps {
  customerId: string;
  active: FichaTab;
  /**
   * Solo en la ficha: cambia de pestaña sin navegar (la URL se actualiza sola).
   * Sin él, cada pestaña es un enlace normal (así se usa en la página de la red).
   */
  onSelectInPage?: (tab: InPageTab) => void;
}

export function DistributorFichaNav({ customerId, active, onSelectInPage }: DistributorFichaNavProps) {
  const permissions = useAppSelector(selectUserPermissions);
  const roles = useAppSelector(selectUserRoles);
  const items = fichaNavItems(customerId, canSeeStatement(permissions, roles));
  const canSwitchInPage = Boolean(onSelectInPage);

  const onClick = (event: MouseEvent<HTMLAnchorElement>, target: FichaTab) => {
    const action = fichaNavAction(event, target, active, canSwitchInPage);
    if (action === 'stay') event.preventDefault();
    if (action === 'in-page') {
      event.preventDefault();
      onSelectInPage?.(target as InPageTab);
    }
  };

  return (
    <div className="border-b border-gray-200 bg-white">
      <nav aria-label="Secciones de la ficha" className="px-4 sm:px-6 lg:px-8">
        {/* En pantallas angostas la barra se desliza; sin barra de desplazamiento a la vista. */}
        <ul className="-mb-px flex gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] sm:gap-2 [&::-webkit-scrollbar]:hidden">
          {items.map(({ key, label, href, title }) => {
            const Icon = ICONS[key];
            const current = key === active;
            return (
              <li key={key} className="shrink-0">
                <Link
                  href={href}
                  title={title}
                  aria-current={current ? 'page' : undefined}
                  // Las pestañas que cambian sin navegar no necesitan precargar su ruta.
                  prefetch={canSwitchInPage && key !== 'red' ? false : undefined}
                  onClick={(event) => onClick(event, key)}
                  className={cn(
                    'group inline-flex items-center gap-2 whitespace-nowrap rounded-t-md border-b-2 px-3 py-3 text-sm font-medium transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                    current
                      ? 'border-primary text-primary'
                      : 'border-transparent text-gray-600 hover:border-gray-300 hover:text-gray-900',
                  )}
                >
                  <Icon
                    className={cn(
                      'h-5 w-5 shrink-0 transition-colors',
                      current ? 'text-primary' : 'text-gray-400 group-hover:text-gray-500',
                    )}
                    aria-hidden
                  />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
