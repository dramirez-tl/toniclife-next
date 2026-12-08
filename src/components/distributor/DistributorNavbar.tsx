'use client';

// Barra superior del panel del distribuidor (tablet y escritorio, ≥768 px).
// A la izquierda dice en qué sección está; a la derecha, lo de la persona: sus
// boletos de eventos, sus notificaciones y el menú de su cuenta (foto,
// configuración, idioma, cerrar sesión). El sidebar se queda con la navegación.
//
// Sistemas (Diego, 2-dic-2026): "un navbar para la parte de su foto de perfil,
// configuraciones y un botón para que revisen rápido si tienen boletos de
// eventos". En el teléfono sigue la barra azul de pestañas (DistributorTopNav).
//
// Queda fija al deslizar la página: eso lo pone el layout del panel en el
// envoltorio de esta barra (app/distribuidor/layout.tsx), no aquí.

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Bell } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUnreadCount } from '@/hooks/useNotifications';
import { sectionKeyForPath, ticketBadge } from '@/lib/distributor/navbar';
import { CORE_NAV, MORE_GROUPS } from './distributorNav';
import { DistributorUserMenu } from './DistributorUserMenu';
import { EventTicketsButton } from './EventTicketsButton';

const NAV_LINKS = [...CORE_NAV, ...MORE_GROUPS.flatMap((group) => group.items)];
const NOTIFICATIONS_HREF = '/distribuidor/notificaciones';

export function DistributorNavbar() {
  const t = useTranslations('distributor');
  const pathname = usePathname();
  const { data: unread } = useUnreadCount();
  const sectionKey = sectionKeyForPath(pathname, NAV_LINKS);
  const section = NAV_LINKS.find((link) => link.key === sectionKey);
  const SectionIcon = section?.icon;
  const unreadBadge = ticketBadge(unread?.count ?? 0);
  const onNotifications = pathname === NOTIFICATIONS_HREF;

  return (
    <header className="flex h-16 items-center justify-between gap-4 border-b border-border bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80 lg:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        {SectionIcon && (
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary/50 text-primary">
            <SectionIcon className="h-5 w-5" />
          </span>
        )}
        <p className="truncate text-base font-semibold text-foreground">
          {section ? t(`nav.${section.key}`) : t('navbar.panel')}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <EventTicketsButton />
        <Link
          href={NOTIFICATIONS_HREF}
          aria-label={
            unreadBadge
              ? t('navbar.notificationsAriaCount', { count: unread?.count ?? 0 })
              : t('topnav.notifications')
          }
          title={t('topnav.notifications')}
          className={cn(
            'relative inline-flex size-10 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
            onNotifications && 'bg-accent text-foreground',
          )}
        >
          <Bell className="size-5" aria-hidden="true" />
          {unreadBadge && (
            <span
              className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-white ring-2 ring-background"
              aria-hidden="true"
            >
              {unreadBadge}
            </span>
          )}
        </Link>
        <span className="mx-1.5 h-6 w-px bg-border" aria-hidden="true" />
        <DistributorUserMenu />
      </div>
    </header>
  );
}
