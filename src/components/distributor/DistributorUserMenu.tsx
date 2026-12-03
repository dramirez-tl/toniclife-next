'use client';

// Menú de la cuenta en la barra del panel: la foto (o las iniciales), el nombre
// y, al abrirlo, lo de la cuenta: configuración, idioma, tutorial, la tienda y
// cerrar sesión. Antes todo esto iba al pie del sidebar.

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft, ChevronDown, CircleHelp, LogOut, Settings, Store } from 'lucide-react';
import { toast } from 'sonner';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { logoutAsync, selectUser } from '@/store/slices/authSlice';
import { useDistributorDashboard } from '@/hooks/useDistributor';
import { startDistributorTour } from '@/lib/distributorTour';
import { initialsOf } from '@/lib/distributor/navbar';
import { DistributorLanguageToggle } from './DistributorLanguageToggle';

export function DistributorUserMenu() {
  const t = useTranslations('distributor');
  const router = useRouter();
  const dispatch = useAppDispatch();
  const user = useAppSelector(selectUser);
  const { profile } = useDistributorDashboard();

  const fullName =
    `${user?.firstName || profile?.firstName || ''} ${user?.lastName || ''}`.trim() ||
    t('sidebar.distributor');
  const rankLabel = profile?.rankLabel || t('sidebar.distributor');
  const initials = initialsOf(user?.firstName || profile?.firstName, user?.lastName, 'DI');
  const photoUrl = user?.photoUrl || null;

  const handleLogout = async () => {
    try {
      await dispatch(logoutAsync()).unwrap();
      toast.success(t('footer.loggedOut'));
      router.push('/login');
    } catch {
      toast.error(t('footer.logoutError'));
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t('navbar.openAccountMenu')}
          className="group flex min-w-0 items-center gap-2.5 rounded-full py-1 pl-1 pr-2 outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent"
        >
          <Avatar className="size-9 border border-border">
            {photoUrl && <AvatarImage src={photoUrl} alt="" className="object-cover" />}
            <AvatarFallback className="bg-primary text-xs font-bold text-primary-foreground">
              {initials}
            </AvatarFallback>
          </Avatar>
          <span className="hidden min-w-0 text-left lg:block">
            <span className="block max-w-[11rem] truncate text-sm font-semibold leading-tight text-foreground">
              {fullName}
            </span>
            <span className="block max-w-[11rem] truncate text-xs leading-tight text-muted-foreground">
              {rankLabel}
            </span>
          </span>
          <ChevronDown
            className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
            aria-hidden="true"
          />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" sideOffset={8} className="w-64">
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate text-sm font-semibold text-foreground">{fullName}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {[rankLabel, profile?.code ? t('topnav.id', { code: profile.code }) : null]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/distribuidor/configuracion">
            <Settings aria-hidden="true" />
            {t('nav.settings')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => startDistributorTour()}>
          <CircleHelp aria-hidden="true" />
          {t('footer.viewTutorial')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/productos">
            <Store aria-hidden="true" />
            {t('footer.goToStore')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/">
            <ArrowLeft aria-hidden="true" />
            {t('footer.backToSite')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {/* Idioma ES/EN: no es un renglón del menú (son dos botones). */}
        <DistributorLanguageToggle tone="light" className="px-2 py-1.5" />
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => void handleLogout()}>
          <LogOut aria-hidden="true" />
          {t('footer.logout')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
