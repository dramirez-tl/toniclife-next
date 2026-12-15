'use client';

// SuccessionForm — captura de la SUCESIÓN DE TITULAR: el trámite (motivo,
// expediente), los datos de quien recibe, dos opciones y la confirmación
// tecleando el número. El servidor valida todo y contesta los campos por
// corregir; aquí solo se detiene lo evidente antes de subir el expediente.

import { useId, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Loader2, TriangleAlert } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { FileUpload } from '@/components/ui/FileUpload';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useApplySuccession } from '@/hooks/useCustomerSuccession';
import { apiErrorInfo } from '@/lib/api-error';
import {
  MARITAL_STATUS_OPTIONS,
  SUCCESSION_FILE_MAX_MB,
  SUCCESSION_REASON_MAX,
  buildSuccessionFormData,
  businessTodayIso,
  checkSuccessionForm,
  emptySuccessionForm,
  problemsByField,
  successionProblemsOf,
} from '@/lib/customer-succession';
import { prepareUploadFile } from '@/lib/files/prepare-upload';
import type {
  SuccessionFormValues,
  SuccessionProblem,
  SuccessionResult,
} from '@/types/customer-succession';

interface SuccessionFormProps {
  customerId: string;
  customerNumber: string | null;
  /** Quien está hoy en la ficha (para que la confirmación diga a quién sustituye). */
  currentHolderName: string;
  /** Direcciones guardadas hoy (para la casilla). */
  addressCount: number;
  /** Algo lo impide: la captura se muestra, pero no se puede aplicar. */
  blocked: boolean;
  onApplied: (result: SuccessionResult, newHolderName: string) => void;
}

const NONE = '__none__';

function Field({
  id,
  label,
  required,
  hint,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <Label htmlFor={id} className="mb-1.5">
        {label}
        {required && (
          <span className="text-destructive" aria-hidden>
            *
          </span>
        )}
      </Label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function SuccessionForm({
  customerId,
  customerNumber,
  currentHolderName,
  addressCount,
  blocked,
  onApplied,
}: SuccessionFormProps) {
  const uid = useId();
  const fid = (field: string) => `${uid}-${field}`;
  const apply = useApplySuccession();
  const [values, setValues] = useState<SuccessionFormValues>(emptySuccessionForm);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);

  const today = businessTodayIso();
  const busy = apply.isPending;
  const disabled = blocked || busy;
  const hasEmail = values.email.trim().length > 0;
  const newHolderName = [values.firstName, values.lastName, values.mothersLastName]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ')
    .toUpperCase();

  const set = <K extends keyof SuccessionFormValues>(key: K, value: SuccessionFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const showProblems = (problems: SuccessionProblem[]) => {
    const byField = problemsByField(problems);
    setErrors(byField);
    const first = problems[0]?.field;
    if (first) {
      // El primer campo por corregir queda a la vista y con el foco.
      requestAnimationFrame(() => {
        const node = document.getElementById(fid(first));
        node?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        node?.focus({ preventScroll: true });
      });
    }
  };

  const review = (event: React.FormEvent) => {
    event.preventDefault();
    if (disabled) return;
    const problems = checkSuccessionForm(values, { customerNumber, hasFile: !!file, today });
    if (problems.length > 0) {
      showProblems(problems);
      toast.error(
        problems.length === 1 ? problems[0].message : `Hay ${problems.length} datos por corregir; están marcados.`,
      );
      return;
    }
    setErrors({});
    setConfirmOpen(true);
  };

  const submit = async () => {
    if (!file || busy) return;
    setConfirmOpen(false);
    setProgress(0);
    try {
      const result = await apply.mutateAsync({
        customerId,
        form: buildSuccessionFormData(values, file),
        onProgress: setProgress,
      });
      onApplied(result, newHolderName);
    } catch (err) {
      const problems = successionProblemsOf(err);
      if (problems.length > 0) showProblems(problems);
      toast.error(
        apiErrorInfo(err, 'No se pudo aplicar la sucesión. No se cambió nada en la ficha.', {
          forbidden: 'Tu usuario no tiene el permiso para aplicar sucesiones de titular.',
        }).message,
      );
    } finally {
      setProgress(null);
    }
  };

  const describedBy = (field: string, hint?: boolean) =>
    errors[field] ? `${fid(field)}-error` : hint ? `${fid(field)}-hint` : undefined;

  return (
    <form onSubmit={review} noValidate className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>El trámite</CardTitle>
          <CardDescription>
            Por qué cambia el titular y con qué se sustenta. Queda guardado en el historial del número.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <Field id={fid('reasonCode')} label="Motivo" required>
            <Select
              value={values.reasonCode}
              onValueChange={(v) => set('reasonCode', v === 'other' ? 'other' : 'death')}
              disabled={disabled}
            >
              <SelectTrigger id={fid('reasonCode')} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="death">Defunción del titular</SelectItem>
                <SelectItem value="other">Otro, sustentado por Jurídico</SelectItem>
              </SelectContent>
            </Select>
          </Field>

          <Field
            id={fid('eventDate')}
            label={values.reasonCode === 'death' ? 'Fecha de la defunción' : 'Fecha del hecho'}
            required={values.reasonCode === 'death'}
            error={errors.eventDate}
          >
            <Input
              id={fid('eventDate')}
              type="date"
              max={today}
              value={values.eventDate}
              onChange={(e) => set('eventDate', e.target.value)}
              disabled={disabled}
              aria-invalid={!!errors.eventDate}
              aria-describedby={describedBy('eventDate')}
            />
          </Field>

          <Field
            id={fid('relationship')}
            label="Parentesco de quien recibe"
            required
            hint="Hija, hijo, cónyuge, albacea…"
            error={errors.relationship}
          >
            <Input
              id={fid('relationship')}
              value={values.relationship}
              onChange={(e) => set('relationship', e.target.value)}
              maxLength={60}
              disabled={disabled}
              aria-invalid={!!errors.relationship}
              aria-describedby={describedBy('relationship', true)}
            />
          </Field>

          <Field
            id={fid('reason')}
            label="Motivo y quién lo solicitó"
            required
            hint={`Qué área lo pidió, cuándo y con qué documentos. ${values.reason.trim().length}/${SUCCESSION_REASON_MAX}`}
            error={errors.reason}
            className="md:col-span-2"
          >
            <Textarea
              id={fid('reason')}
              rows={3}
              value={values.reason}
              onChange={(e) => set('reason', e.target.value)}
              maxLength={SUCCESSION_REASON_MAX}
              placeholder="Ej. Lo solicitó Atención y Desarrollo de Líderes por correo el 27-nov; Jurídico validó el acta de defunción y la identificación de la heredera."
              disabled={disabled}
              aria-invalid={!!errors.reason}
              aria-describedby={describedBy('reason', true)}
            />
          </Field>

          <div className="md:col-span-2">
            <FileUpload
              id={fid('file')}
              label="Expediente"
              name="succession-file"
              inputAccept="image/*,application/pdf"
              prepare={prepareUploadFile}
              maxSizeMB={SUCCESSION_FILE_MAX_MB}
              onChange={(next) => {
                setFile(next);
                if (next) {
                  setErrors((prev) => {
                    if (!('file' in prev)) return prev;
                    const rest = { ...prev };
                    delete rest.file;
                    return rest;
                  });
                }
              }}
              progress={progress}
              disabled={disabled}
              hideStatus
            />
            {errors.file ? (
              <p role="alert" className="mt-1 text-xs font-medium text-destructive">
                {errors.file}
              </p>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">
                Un solo archivo con todo el sustento (acta de defunción, identificaciones, solicitud firmada), de
                preferencia en PDF; hasta {SUCCESSION_FILE_MAX_MB} MB. Se guarda en privado junto al historial.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Quien recibe el número</CardTitle>
          <CardDescription>
            Sus datos como aparecen en su identificación. Sus datos fiscales, su cuenta de banco y sus documentos los
            registra después, igual que cualquier distribuidor.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <Field id={fid('firstName')} label="Nombre(s)" required error={errors.firstName}>
            <Input
              id={fid('firstName')}
              value={values.firstName}
              onChange={(e) => set('firstName', e.target.value)}
              maxLength={150}
              autoComplete="off"
              disabled={disabled}
              aria-invalid={!!errors.firstName}
              aria-describedby={describedBy('firstName')}
            />
          </Field>
          <Field id={fid('lastName')} label="Primer apellido" required error={errors.lastName}>
            <Input
              id={fid('lastName')}
              value={values.lastName}
              onChange={(e) => set('lastName', e.target.value)}
              maxLength={150}
              autoComplete="off"
              disabled={disabled}
              aria-invalid={!!errors.lastName}
              aria-describedby={describedBy('lastName')}
            />
          </Field>
          <Field id={fid('mothersLastName')} label="Segundo apellido" error={errors.mothersLastName}>
            <Input
              id={fid('mothersLastName')}
              value={values.mothersLastName}
              onChange={(e) => set('mothersLastName', e.target.value)}
              maxLength={150}
              autoComplete="off"
              disabled={disabled}
              aria-invalid={!!errors.mothersLastName}
              aria-describedby={describedBy('mothersLastName')}
            />
          </Field>
          <Field
            id={fid('dateOfBirth')}
            label="Fecha de nacimiento"
            required
            hint="Debe ser mayor de edad."
            error={errors.dateOfBirth}
          >
            <Input
              id={fid('dateOfBirth')}
              type="date"
              max={today}
              value={values.dateOfBirth}
              onChange={(e) => set('dateOfBirth', e.target.value)}
              disabled={disabled}
              aria-invalid={!!errors.dateOfBirth}
              aria-describedby={describedBy('dateOfBirth', true)}
            />
          </Field>
          <Field id={fid('curp')} label="CURP" hint="18 caracteres." error={errors.curp}>
            <Input
              id={fid('curp')}
              value={values.curp}
              onChange={(e) => set('curp', e.target.value.toUpperCase())}
              maxLength={18}
              autoComplete="off"
              className="uppercase"
              disabled={disabled}
              aria-invalid={!!errors.curp}
              aria-describedby={describedBy('curp', true)}
            />
          </Field>
          <Field
            id={fid('email')}
            label="Correo"
            hint="Con él crea su contraseña y entra al sistema. Sin correo no podrá entrar todavía."
            error={errors.email}
          >
            <Input
              id={fid('email')}
              type="email"
              value={values.email}
              onChange={(e) => set('email', e.target.value)}
              maxLength={255}
              autoComplete="off"
              disabled={disabled}
              aria-invalid={!!errors.email}
              aria-describedby={describedBy('email', true)}
            />
          </Field>
          <Field id={fid('phone')} label="Teléfono" hint="10 dígitos." error={errors.phone}>
            <Input
              id={fid('phone')}
              type="tel"
              inputMode="tel"
              value={values.phone}
              onChange={(e) => set('phone', e.target.value)}
              maxLength={20}
              autoComplete="off"
              disabled={disabled}
              aria-invalid={!!errors.phone}
              aria-describedby={describedBy('phone', true)}
            />
          </Field>
          <Field id={fid('maritalStatus')} label="Estado civil" error={errors.maritalStatus}>
            <Select
              value={values.maritalStatus || NONE}
              onValueChange={(v) => set('maritalStatus', v === NONE ? '' : v)}
              disabled={disabled}
            >
              <SelectTrigger id={fid('maritalStatus')} className="w-full" aria-invalid={!!errors.maritalStatus}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Sin capturar</SelectItem>
                {MARITAL_STATUS_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id={fid('nationality')} label="Nacionalidad" error={errors.nationality}>
            <Input
              id={fid('nationality')}
              value={values.nationality}
              onChange={(e) => set('nationality', e.target.value)}
              maxLength={60}
              disabled={disabled}
              aria-invalid={!!errors.nationality}
              aria-describedby={describedBy('nationality')}
            />
          </Field>
          <Field id={fid('postalCode')} label="Código postal" error={errors.postalCode}>
            <Input
              id={fid('postalCode')}
              inputMode="numeric"
              value={values.postalCode}
              onChange={(e) => set('postalCode', e.target.value)}
              maxLength={10}
              disabled={disabled}
              aria-invalid={!!errors.postalCode}
              aria-describedby={describedBy('postalCode')}
            />
          </Field>
          <Field
            id={fid('identificationType')}
            label="Tipo de identificación"
            hint="INE, pasaporte…"
            error={errors.identificationType}
          >
            <Input
              id={fid('identificationType')}
              value={values.identificationType}
              onChange={(e) => set('identificationType', e.target.value)}
              maxLength={40}
              disabled={disabled}
              aria-invalid={!!errors.identificationType}
              aria-describedby={describedBy('identificationType', true)}
            />
          </Field>
          <Field id={fid('ineNumber')} label="Número de la identificación" error={errors.ineNumber}>
            <Input
              id={fid('ineNumber')}
              value={values.ineNumber}
              onChange={(e) => set('ineNumber', e.target.value)}
              maxLength={20}
              autoComplete="off"
              disabled={disabled}
              aria-invalid={!!errors.ineNumber}
              aria-describedby={describedBy('ineNumber')}
            />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Opciones</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start gap-3">
            <Checkbox
              id={fid('removeAddresses')}
              checked={values.removeAddresses}
              onCheckedChange={(checked) => set('removeAddresses', checked === true)}
              disabled={disabled}
              className="mt-0.5"
            />
            <div>
              <Label htmlFor={fid('removeAddresses')}>
                Dar de baja también las direcciones guardadas ({addressCount})
              </Label>
              <p className="mt-1 text-xs text-muted-foreground">
                Son las direcciones de envío de la persona anterior. Si quien recibe vive en el mismo domicilio,
                desmárcala para conservarlas.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Checkbox
              id={fid('sendAccessInvite')}
              checked={values.sendAccessInvite && hasEmail}
              onCheckedChange={(checked) => set('sendAccessInvite', checked === true)}
              disabled={disabled || !hasEmail}
              className="mt-0.5"
            />
            <div>
              <Label htmlFor={fid('sendAccessInvite')}>Mandarle el correo para crear su contraseña</Label>
              <p className="mt-1 text-xs text-muted-foreground">
                {hasEmail
                  ? 'Le llega un enlace vigente 72 horas. La contraseña y las sesiones de la persona anterior dejan de servir en cuanto se aplica la sucesión.'
                  : 'Captura su correo para poder mandárselo. La contraseña y las sesiones de la persona anterior dejan de servir de todos modos.'}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle>Confirmación</CardTitle>
          <CardDescription>
            La sucesión no se deshace desde el sistema: los datos de la persona anterior salen de la ficha y solo quedan
            en el historial.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <Field
            id={fid('confirmNumber')}
            label="Teclea el número de distribuidor de esta ficha"
            required
            error={errors.confirmNumber}
            className="max-w-xs"
          >
            <Input
              id={fid('confirmNumber')}
              inputMode="numeric"
              value={values.confirmNumber}
              onChange={(e) => set('confirmNumber', e.target.value)}
              maxLength={20}
              autoComplete="off"
              className="font-mono"
              disabled={disabled}
              aria-invalid={!!errors.confirmNumber}
              aria-describedby={describedBy('confirmNumber')}
            />
          </Field>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {blocked && (
              <p className="mr-auto text-sm text-destructive">
                No se puede aplicar mientras no se resuelva lo señalado arriba.
              </p>
            )}
            <Button type="submit" variant="destructive" disabled={disabled}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {busy ? 'Aplicando…' : 'Revisar y aplicar'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <AlertDialog open={confirmOpen} onOpenChange={(open) => !busy && setConfirmOpen(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <TriangleAlert className="h-5 w-5 text-destructive" aria-hidden />
              ¿Aplicar la sucesión del número {customerNumber ?? ''}?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>
                  <span className="font-medium text-foreground">{newHolderName}</span> queda como titular en lugar de{' '}
                  <span className="font-medium text-foreground">{currentHolderName}</span>.
                </p>
                <p>
                  Se conservan la red, los puntos, el rango, las compras y las comisiones del número. Se quitan los
                  datos personales, fiscales y de banco, los documentos y el acceso de la persona anterior
                  {values.removeAddresses ? ', y sus direcciones' : ' (las direcciones se conservan)'}.
                </p>
                <p>Esta acción no se deshace desde el sistema.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Seguir revisando</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              Aplicar sucesión
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}

export default SuccessionForm;
