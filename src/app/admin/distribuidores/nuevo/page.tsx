// app/admin/distribuidores/nuevo/page.tsx - Alta de un distribuidor o cliente.
//
// Sistemas (Diego, 8-dic-2026): «si puedes mejorar la pantalla de alta de
// distribuidor también estaría genial». Lo que se corrigió (reglas y pruebas en
// lib/customer-registration.ts):
//   - el apellido materno ahora sí se guarda;
//   - RFC y CURP se guardan en mayúsculas (antes solo se VEÍAN así y el API los
//     rechazaba) y se validan al teclear;
//   - el RFC es el DEL DISTRIBUIDOR: se avisa si no cuadra con la CURP (parece
//     de otra persona) o si ya está en otras cuentas;
//   - la CURP llena la fecha de nacimiento;
//   - el régimen fiscal es la clave del SAT, no texto libre;
//   - el kit ya no trae precios escritos a mano;
//   - al guardar se abre la ficha nueva.
'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  StarIcon,
  UserGroupIcon,
  UserIcon,
  UserPlusIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { PermissionGuard } from '@/components/auth';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  clearError,
  createCustomer,
  fetchCustomerByReferralCode,
  selectCustomersError,
  selectCustomersLoading,
} from '@/store/slices/customersSlice';
import { selectUserPermissions, selectUserRoles } from '@/store/slices/authSlice';
import { customersService } from '@/services/customers.service';
import { useActiveCountries, useActivePriceTypes } from '@/hooks/useConfig';
import { useActiveBranches } from '@/hooks/useBranches';
import { findPriceTypeIdForCustomerType } from '@/lib/priceType';
import { canSeeRfcInList } from '@/lib/customer-rfc';
import {
  EMPTY_REGISTRATION,
  KIT_TYPES,
  PERSON_TAX_REGIMES,
  birthDateFromCurp,
  buildCreatePayload,
  cleanOfficialId,
  registrationProblems,
  rfcInUseMessage,
  rfcLooksForeign,
  rfcToCheck,
  type RegistrationField,
  type RegistrationForm,
  type RegistrationType,
} from '@/lib/customer-registration';
import type { Customer } from '@/types/customer';

const TYPES: ReadonlyArray<{
  value: RegistrationType;
  label: string;
  hint: string;
  icon: typeof UserIcon;
  iconClass: string;
}> = [
  { value: 'distributor', label: 'Distribuidor', hint: 'Vende, recluta y genera red', icon: UserGroupIcon, iconClass: 'text-primary' },
  { value: 'preferred_customer', label: 'Preferente', hint: 'Precio preferente, sin red ni puntos', icon: StarIcon, iconClass: 'text-amber-500' },
  { value: 'final_customer', label: 'Cliente', hint: 'Solo compra a precio público', icon: UserIcon, iconClass: 'text-purple-600' },
];

const TYPE_NOUN: Record<RegistrationType, string> = {
  distributor: 'Distribuidor',
  preferred_customer: 'Cliente preferente',
  final_customer: 'Cliente',
};

export default function NuevoDistribuidorPage() {
  return (
    <PermissionGuard permissions={['customers:create', 'customers:*']}>
      <NuevoDistribuidorContent />
    </PermissionGuard>
  );
}

function NuevoDistribuidorContent() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const isLoading = useAppSelector(selectCustomersLoading);
  const apiError = useAppSelector(selectCustomersError);
  const roles = useAppSelector(selectUserRoles);
  const permissions = useAppSelector(selectUserPermissions);
  const { data: priceTypes } = useActivePriceTypes();
  const { data: branches } = useActiveBranches();
  const { data: activeCountries } = useActiveCountries();

  const [form, setForm] = useState<RegistrationForm>(EMPTY_REGISTRATION);
  const [submitted, setSubmitted] = useState(false);
  const [sponsorCode, setSponsorCode] = useState('');
  const [sponsor, setSponsor] = useState<Customer | null>(null);
  const [sponsorError, setSponsorError] = useState('');
  const [searchingSponsor, setSearchingSponsor] = useState(false);

  // Un error de un intento anterior no debe recibir a quien abre la pantalla.
  useEffect(() => {
    dispatch(clearError());
  }, [dispatch]);

  const set = <K extends keyof RegistrationForm>(key: K, value: RegistrationForm[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const problems = useMemo(() => registrationProblems(form), [form]);
  /** El error de un campo se enseña al intentar guardar o cuando ya escribió algo en él. */
  const errorOf = (field: RegistrationField, typed = false): string | undefined =>
    submitted || typed ? problems[field] : undefined;

  const isDistributor = form.customerType === 'distributor';
  const curpBirthDate = birthDateFromCurp(form.curp);
  const foreignRfc = rfcLooksForeign(form);

  // ¿El RFC ya está en otras cuentas? Solo se pregunta con un RFC completo y a
  // quien el API le deja ver el RFC en la lista (nunca bloquea el alta).
  const rfcKey = rfcToCheck(form.rfc);
  const canCheckRfc = canSeeRfcInList(roles, permissions);
  const rfcInUse = useQuery({
    queryKey: ['customers', 'rfc-in-use', rfcKey],
    queryFn: () => customersService.getAll({ includeRfc: true, rfc: rfcKey as string, limit: 3 }),
    enabled: !!rfcKey && canCheckRfc,
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
    retry: false,
  });
  const rfcInUseText = rfcKey && rfcInUse.data
    ? rfcInUseMessage(rfcInUse.data.total, rfcInUse.data.data.map((c) => c.customerNumber))
    : null;

  const handleCurp = (raw: string) => {
    const curp = cleanOfficialId(raw).slice(0, 18);
    const fromCurp = birthDateFromCurp(curp);
    setForm((prev) => ({
      ...prev,
      curp,
      // La CURP trae la fecha de nacimiento: se llena sola si estaba vacía.
      birthDate: prev.birthDate || fromCurp || '',
    }));
  };

  const handleBranch = (branchId: string) => {
    const branch = (branches ?? []).find((b) => b.id === branchId);
    setForm((prev) => ({
      ...prev,
      branchId,
      // El país de la sucursal, mientras no se haya elegido otro.
      countryId: prev.countryId || branch?.countryId || '',
    }));
  };

  const handleSearchSponsor = async () => {
    const code = sponsorCode.trim();
    if (!code) {
      setSponsorError('Escribe el número o código del patrocinador.');
      return;
    }
    setSearchingSponsor(true);
    setSponsorError('');
    setSponsor(null);
    set('sponsorId', '');
    try {
      // El API responde 200 sin datos cuando el código no existe (no un 404).
      const result = (await dispatch(fetchCustomerByReferralCode(code)).unwrap()) as Customer | null;
      const sponsorId = result?.id;
      if (!result || !sponsorId) {
        setSponsorError('No se encontró un distribuidor con ese código.');
        return;
      }
      setSponsor(result);
      setForm((prev) => ({ ...prev, sponsorId, withoutSponsor: false }));
    } catch {
      setSponsorError('No se encontró un distribuidor con ese código.');
    } finally {
      setSearchingSponsor(false);
    }
  };

  const clearSponsor = () => {
    setSponsor(null);
    setSponsorCode('');
    set('sponsorId', '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    dispatch(clearError());
    setSubmitted(true);
    if (Object.keys(problems).length > 0) {
      toast.error('Revisa los campos marcados antes de guardar.');
      return;
    }
    const priceTypeId = findPriceTypeIdForCustomerType(priceTypes, form.customerType);
    if (!priceTypeId) {
      toast.error('No se encontró el tipo de precio para este tipo de cliente; revisa el catálogo de tipos de precio.');
      return;
    }
    try {
      const created = await dispatch(createCustomer(buildCreatePayload(form, priceTypeId))).unwrap();
      toast.success(
        `${TYPE_NOUN[form.customerType]} ${created.customerNumber ? `#${created.customerNumber} ` : ''}registrado.`,
      );
      router.push(`/admin/distribuidores/${created.id}`);
    } catch {
      // El mensaje del servidor queda en `apiError` (correo o CURP ya registrados, etc.).
    }
  };

  const fieldError = (text?: string) =>
    text ? (
      <p className="mt-1 text-xs text-destructive" role="alert">
        {text}
      </p>
    ) : null;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-gray-50">
      <div className="bg-gradient-to-r from-[#3E667D] to-[#0A4B94] text-white">
        <div className="px-4 py-10 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <Button asChild variant="ghost" size="icon" className="text-white hover:bg-white/10 hover:text-white">
              <Link href="/admin/distribuidores" aria-label="Volver a distribuidores">
                <ArrowLeftIcon className="h-6 w-6" />
              </Link>
            </Button>
            <div>
              <div className="mb-1 flex items-center gap-3">
                <UserPlusIcon className="h-9 w-9" aria-hidden />
                <h1 className="text-3xl font-bold sm:text-4xl">Nuevo registro</h1>
              </div>
              <p className="text-base text-white/80 sm:text-lg">Alta de un distribuidor o cliente desde el admin</p>
            </div>
          </div>
        </div>
      </div>

      {/* Formulario de captura: centrado (regla del admin para formularios). */}
      <form
        onSubmit={handleSubmit}
        noValidate
        className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:px-8 [&_[data-slot=label]]:mb-1.5"
      >
        {apiError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert">
            <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <span>{apiError}</span>
          </div>
        )}

        {/* Tipo de registro */}
        <Card>
          <CardContent className="p-6">
            <h2 className="mb-4 text-lg font-semibold text-foreground">Tipo de registro</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3" role="radiogroup" aria-label="Tipo de registro">
              {TYPES.map((type) => {
                const active = form.customerType === type.value;
                const Icon = type.icon;
                return (
                  <button
                    key={type.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => set('customerType', type.value)}
                    className={`flex items-center gap-3 rounded-lg border-2 p-4 text-left transition-colors ${
                      active ? 'border-primary bg-secondary/40' : 'border-border hover:border-muted-foreground/40'
                    }`}
                  >
                    <Icon className={`h-6 w-6 shrink-0 ${type.iconClass}`} aria-hidden />
                    <span>
                      <span className="block font-medium text-foreground">{type.label}</span>
                      <span className="block text-sm text-muted-foreground">{type.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Datos personales */}
        <Card>
          <CardContent className="p-6">
            <h2 className="mb-4 text-lg font-semibold text-foreground">Datos personales</h2>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              <div>
                <Label htmlFor="r-first">Nombre(s) *</Label>
                <Input
                  id="r-first"
                  value={form.firstName}
                  onChange={(e) => set('firstName', e.target.value)}
                  autoComplete="off"
                  aria-invalid={!!errorOf('firstName')}
                />
                {fieldError(errorOf('firstName'))}
              </div>
              <div>
                <Label htmlFor="r-last">Apellido paterno *</Label>
                <Input
                  id="r-last"
                  value={form.lastName}
                  onChange={(e) => set('lastName', e.target.value)}
                  autoComplete="off"
                  aria-invalid={!!errorOf('lastName')}
                />
                {fieldError(errorOf('lastName'))}
              </div>
              <div>
                <Label htmlFor="r-mother">Apellido materno</Label>
                <Input
                  id="r-mother"
                  value={form.lastNameMother}
                  onChange={(e) => set('lastNameMother', e.target.value)}
                  autoComplete="off"
                />
              </div>
            </div>
            <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <Label htmlFor="r-email">Correo electrónico *</Label>
                <Input
                  id="r-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => set('email', e.target.value)}
                  placeholder="correo@ejemplo.com"
                  autoComplete="off"
                  aria-invalid={!!errorOf('email', form.email.includes('@'))}
                />
                {fieldError(errorOf('email', form.email.includes('@')))}
              </div>
              <div>
                <Label>Teléfono</Label>
                <PhoneInput value={form.phone} onChange={(v) => set('phone', v)} />
              </div>
              <div>
                <Label htmlFor="r-curp">CURP</Label>
                <Input
                  id="r-curp"
                  value={form.curp}
                  onChange={(e) => handleCurp(e.target.value)}
                  maxLength={18}
                  placeholder="18 caracteres"
                  className="font-mono uppercase"
                  autoComplete="off"
                  aria-invalid={!!errorOf('curp', form.curp.length === 18)}
                />
                {fieldError(errorOf('curp', form.curp.length === 18)) ?? (
                  <p className="mt-1 text-xs text-muted-foreground">Con la CURP se llena sola la fecha de nacimiento.</p>
                )}
              </div>
              <div>
                <Label htmlFor="r-birth">Fecha de nacimiento</Label>
                <Input
                  id="r-birth"
                  type="date"
                  value={form.birthDate}
                  onChange={(e) => set('birthDate', e.target.value)}
                  aria-invalid={!!errorOf('birthDate', true)}
                />
                {fieldError(errorOf('birthDate', true))}
                {problems.birthDate && curpBirthDate && (
                  <button
                    type="button"
                    className="mt-1 text-xs font-medium text-primary underline-offset-2 hover:underline"
                    onClick={() => set('birthDate', curpBirthDate)}
                  >
                    Usar la fecha de la CURP
                  </button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Identificación fiscal */}
        <Card>
          <CardContent className="p-6">
            <h2 className="text-lg font-semibold text-foreground">RFC del {isDistributor ? 'distribuidor' : 'cliente'}</h2>
            <p className="mb-4 mt-1 text-sm text-muted-foreground">
              Aquí va <strong className="text-foreground">su propio RFC</strong> (opcional). El RFC de la persona a quien se le
              facturan sus compras no se captura aquí: se captura al facturar.
            </p>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <Label htmlFor="r-rfc">RFC</Label>
                <Input
                  id="r-rfc"
                  value={form.rfc}
                  onChange={(e) => setForm((prev) => ({ ...prev, rfc: cleanOfficialId(e.target.value).slice(0, 13), rfcConfirmed: false }))}
                  maxLength={13}
                  placeholder="12 o 13 caracteres"
                  className="font-mono uppercase"
                  autoComplete="off"
                  aria-invalid={!!errorOf('rfc', form.rfc.length >= 12)}
                />
                {fieldError(errorOf('rfc', form.rfc.length >= 12))}
                {foreignRfc && (
                  <label className="mt-2 flex items-start gap-2 text-sm text-foreground">
                    <Checkbox
                      checked={form.rfcConfirmed}
                      onCheckedChange={(checked) => set('rfcConfirmed', checked === true)}
                      className="mt-0.5"
                    />
                    <span>Revisé su constancia: el RFC sí es de esta persona aunque no cuadre con la CURP.</span>
                  </label>
                )}
                {rfcInUseText && (
                  <p
                    className="mt-2 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                    role="status"
                    data-testid="rfc-in-use"
                  >
                    <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <span>{rfcInUseText}</span>
                  </p>
                )}
              </div>
              <div>
                <Label>Régimen fiscal (opcional)</Label>
                <SearchableSelect
                  options={PERSON_TAX_REGIMES.map((r) => ({ value: r.value, label: r.label }))}
                  value={form.taxRegime}
                  onChange={(value) => set('taxRegime', value)}
                  placeholder="Sin definir"
                  allLabel="Sin definir"
                  allValue=""
                />
                <p className="mt-1 text-xs text-muted-foreground">Clave del SAT. Si no se sabe, déjalo sin definir.</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Sucursal y país */}
        <Card>
          <CardContent className="p-6">
            <h2 className="mb-4 text-lg font-semibold text-foreground">Sucursal y país</h2>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <Label>Sucursal de registro *</Label>
                <SearchableSelect
                  options={(branches ?? []).map((b) => ({ value: b.id, label: `${b.name} (${b.code})` }))}
                  value={form.branchId}
                  onChange={handleBranch}
                  placeholder="Selecciona la sucursal"
                  showAllOption={false}
                  className={errorOf('branchId') ? 'border-destructive' : ''}
                />
                {fieldError(errorOf('branchId')) ?? (
                  <p className="mt-1 text-xs text-muted-foreground">El registro queda asociado a esta sucursal.</p>
                )}
              </div>
              <div>
                <Label>País de residencia</Label>
                <SearchableSelect
                  options={(activeCountries ?? []).map((c) => ({ value: c.id, label: c.name }))}
                  value={form.countryId}
                  onChange={(value) => set('countryId', value)}
                  placeholder="Selecciona el país"
                  showAllOption={false}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Define la moneda y el catálogo. Se toma el de la sucursal si no eliges otro.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Red (solo distribuidores) */}
        {isDistributor && (
          <Card>
            <CardContent className="p-6">
              <h2 className="mb-4 text-lg font-semibold text-foreground">Red</h2>
              <div>
                <Label htmlFor="r-sponsor">Patrocinador *</Label>
                {sponsor ? (
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                    <span className="flex items-center gap-2 text-sm text-emerald-900">
                      <CheckCircleIcon className="h-5 w-5 text-emerald-600" aria-hidden />
                      <span>
                        <span className="font-medium">
                          {sponsor.firstName} {sponsor.lastName}
                        </span>
                        {sponsor.customerNumber ? ` · #${sponsor.customerNumber}` : ''}
                      </span>
                    </span>
                    <Button type="button" variant="ghost" size="sm" onClick={clearSponsor}>
                      Cambiar
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="mt-1 flex gap-2">
                      <Input
                        id="r-sponsor"
                        value={sponsorCode}
                        onChange={(e) => setSponsorCode(e.target.value.toUpperCase())}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSearchSponsor();
                          }
                        }}
                        placeholder="Número o código del patrocinador"
                        disabled={form.withoutSponsor}
                        autoComplete="off"
                        aria-invalid={!!errorOf('sponsor')}
                      />
                      <Button type="button" onClick={() => void handleSearchSponsor()} disabled={searchingSponsor || form.withoutSponsor}>
                        {searchingSponsor && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                        Buscar
                      </Button>
                    </div>
                    {fieldError(sponsorError || errorOf('sponsor'))}
                    <label className="mt-3 flex items-start gap-2 text-sm text-foreground">
                      <Checkbox
                        checked={form.withoutSponsor}
                        onCheckedChange={(checked) => {
                          setSponsorError('');
                          set('withoutSponsor', checked === true);
                        }}
                        className="mt-0.5"
                      />
                      <span>
                        Registrar sin patrocinador
                        <span className="block text-xs text-muted-foreground">
                          No queda colocado en la red de nadie. Úsalo solo si así debe ser.
                        </span>
                      </span>
                    </label>
                  </>
                )}
              </div>

              <div className="mt-6">
                <Label>Tipo de kit de inicio</Label>
                <div className="mt-1 grid grid-cols-3 gap-3" role="radiogroup" aria-label="Tipo de kit de inicio">
                  {KIT_TYPES.map((kit) => {
                    const active = form.kitType === kit.value;
                    return (
                      <button
                        key={kit.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => set('kitType', kit.value)}
                        className={`rounded-lg border-2 p-3 text-center text-sm font-medium transition-colors ${
                          active ? 'border-primary bg-secondary/40 text-foreground' : 'border-border text-muted-foreground hover:border-muted-foreground/40'
                        }`}
                      >
                        {kit.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Solo indica el tipo. El kit se cobra en caja con su precio vigente.
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="flex items-center justify-end gap-3">
          <Button asChild variant="outline">
            <Link href="/admin/distribuidores">Cancelar</Link>
          </Button>
          <Button type="submit" disabled={isLoading}>
            {isLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {isLoading ? 'Guardando…' : `Registrar ${TYPE_NOUN[form.customerType].toLowerCase()}`}
          </Button>
        </div>
      </form>
    </div>
  );
}
