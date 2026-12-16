'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  ArrowLeftIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  EnvelopeIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { useAppDispatch } from '@/store/hooks';
import { clearEmailLinkRequired, setUser } from '@/store/slices/authSlice';
import { authService, type UserResponse } from '@/services/auth.service';
import { resolvePortal } from '@/lib/auth-roles';
import {
  keepEmailLinkCode,
  onlyCodeDigits,
  readEmailLinkCode,
  readKeptEmailLinkCode,
  readPendingEmailLink,
  resendWait,
  savePendingEmailLink,
  type PendingEmailLink,
} from '@/lib/email-link-pending';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';

const CODE_LENGTH = 6;

function apiError(error: unknown): { status?: number; message?: string } {
  const response = (error as { response?: { status?: number; data?: { message?: string | string[] } } })
    ?.response;
  const message = response?.data?.message;
  return {
    status: response?.status,
    message: Array.isArray(message) ? message.join(' ') : message,
  };
}

/**
 * Primer acceso del distribuidor: vincula su correo con un código de 6 dígitos (o con Google).
 * El avance se guarda en el navegador (lib/email-link-pending.ts): quien sale a ver su correo
 * y pierde la pantalla regresa al punto donde iba, con el mismo código.
 */
export default function VincularCorreoPage() {
  const [start, setStart] = useState<{ pending: PendingEmailLink; code: string } | null>(null);

  useEffect(() => {
    // Llega desde el botón del correo (`#c=123456`) o después de volver a entrar.
    const fromEmail = readEmailLinkCode(window.location.hash);
    if (fromEmail) keepEmailLinkCode(fromEmail);
    const pending = readPendingEmailLink();
    if (!pending) {
      window.location.replace('/login');
      return;
    }
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    // El navegador es la fuente: en el servidor no hay nada que leer.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStart({ pending, code: readKeptEmailLinkCode() ?? '' });
  }, []);

  if (!start) return null;
  return <EmailLinkSteps initial={start.pending} initialCode={start.code} />;
}

function EmailLinkSteps({ initial, initialCode }: { initial: PendingEmailLink; initialCode: string }) {
  const dispatch = useAppDispatch();
  const [pending, setPending] = useState(initial);
  const [step, setStep] = useState<1 | 2>(initial.codeSentTo ? 2 : 1);
  const [email, setEmail] = useState(initial.codeSentTo ?? '');
  const [code, setCode] = useState(initialCode);
  const [emailError, setEmailError] = useState('');
  const [codeError, setCodeError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  // El permiso del paso dura una hora: después hay que volver a entrar.
  const [expired, setExpired] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);

  const [now, setNow] = useState(() => Date.now());
  const wait = resendWait(pending.codeSentAt, now);
  useEffect(() => {
    if (wait === 0) return;
    const timer = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(timer);
  }, [wait, now]);

  const sendCode = async (to: string, resend: boolean) => {
    setEmailError('');
    setCodeError('');
    setIsLoading(true);
    try {
      await authService.linkEmail({ linkToken: pending.linkToken, email: to });
      const sentAt = Date.now();
      setPending(savePendingEmailLink({ ...pending, codeSentTo: to, codeSentAt: sentAt }));
      setNow(sentAt);
      if (!resend) {
        setCode('');
        keepEmailLinkCode(null);
      }
      setStep(2);
      toast.success(resend ? 'Te enviamos el código otra vez' : 'Código enviado a tu correo electrónico');
      setTimeout(() => codeRef.current?.focus(), 100);
    } catch (error) {
      const { status, message } = apiError(error);
      if (status === 401) {
        setExpired(true);
        return;
      }
      const text = message || 'No pudimos enviar el código. Revisa tu conexión e intenta de nuevo.';
      toast.error(text);
      if (resend) setCodeError(text);
      else setEmailError(text);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendCode = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setEmailError('El correo electrónico es requerido');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setEmailError('Ingresa un correo electrónico válido');
      return;
    }
    void sendCode(trimmedEmail, false);
  };

  const finish = (user: UserResponse) => {
    dispatch(setUser(user));
    dispatch(clearEmailLinkRequired());
    // Portal por CATEGORÍA del rol (ver lib/auth-roles.ts) — sin listas quemadas.
    const portal = resolvePortal(user.roleCategory, user.roles?.[0]);
    window.location.href = portal === 'admin' ? '/admin' : '/distribuidor';
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== CODE_LENGTH) {
      setCodeError('Escribe los 6 dígitos del código');
      return;
    }
    setCodeError('');
    setIsLoading(true);
    try {
      const response = await authService.verifyLinkEmail({ linkToken: pending.linkToken, code });
      toast.success('Correo vinculado exitosamente');
      finish(response.user);
    } catch (error) {
      const { status, message } = apiError(error);
      if (status === 401) {
        setExpired(true);
        return;
      }
      setCodeError(message || 'No pudimos revisar el código. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setIsLoading(false);
    }
  };

  /** "Continuar con Google": el correo verificado por Google sustituye al código. */
  const handleGoogleLinkEmail = async (idToken: string) => {
    setIsLoading(true);
    try {
      const response = await authService.linkEmailWithGoogle({ linkToken: pending.linkToken, idToken });
      toast.success('Cuenta de Google vinculada');
      finish(response.user);
    } catch (error) {
      const { status, message } = apiError(error);
      // Un 401 que no habla de Google es del permiso del paso: venció o ya se usó.
      if (status === 401 && !/google/i.test(message ?? '')) {
        setExpired(true);
        return;
      }
      const text = message || 'No se pudo vincular tu cuenta de Google';
      toast.error(text);
      if (step === 1) setEmailError(text);
      else setCodeError(text);
    } finally {
      setIsLoading(false);
    }
  };

  const handleChangeEmail = () => {
    setStep(1);
    setCode('');
    setCodeError('');
  };

  /** Sale del paso. Al volver a entrar conserva el número y, si lo tenía, el código. */
  const leave = (again: boolean) => {
    dispatch(clearEmailLinkRequired());
    if (again && code.length === CODE_LENGTH) keepEmailLinkCode(code);
    window.location.href = again ? `/login#u=${encodeURIComponent(pending.legacyId)}` : '/login';
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-primary/10 px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-center">
        <div className="w-full max-w-md space-y-6">
          <div className="text-center">
            <Link href="/">
              <Image
                src="/images/logo/svg/logo-text-blue-r.svg"
                alt="Tonic Life"
                width={180}
                height={64}
                className="mx-auto mb-4 h-10 w-auto"
              />
            </Link>
            <div className="inline-flex items-center gap-2 rounded-full bg-primary/8 px-3 py-1 text-xs font-medium text-primary">
              <ShieldCheckIcon className="h-3.5 w-3.5" />
              Vinculación de correo
            </div>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">
              {expired ? 'Entra otra vez para continuar' : step === 1 ? 'Vincular correo electrónico' : 'Escribe tu código'}
            </h2>
            <p className="mt-2 text-sm text-gray-600">
              Hola <span className="font-semibold text-primary">{pending.distributorName}</span>
              {step === 1 || expired ? ', vincula un correo electrónico a tu cuenta de distribuidor' : ', tu número de distribuidor es'}
              <span className="font-mono font-semibold text-primary"> #{pending.legacyId}</span>.
            </p>
          </div>

          <Card className="rounded-3xl border border-gray-100 bg-white/95 shadow-2xl shadow-gray-200/70 backdrop-blur">
            <CardContent className="p-7 sm:p-8 lg:p-9">
              {expired ? (
                <div className="space-y-6">
                  <p className="text-sm text-gray-700">
                    Por seguridad, este paso dura una hora. Entra de nuevo con tu número de distribuidor y tu
                    contraseña. Si ya habías terminado, entrarás directo a tu cuenta.
                  </p>
                  <Button type="button" size="lg" className="h-12 w-full text-base font-semibold" onClick={() => leave(true)}>
                    Entrar otra vez
                  </Button>
                </div>
              ) : (
                <>
                  {/* Avance: correo → código */}
                  <div className="mb-6 flex items-center justify-center gap-3" aria-label={`Paso ${step} de 2`}>
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                      {step > 1 ? <CheckCircleIcon className="h-5 w-5" /> : '1'}
                    </div>
                    <div className={`h-0.5 w-12 ${step > 1 ? 'bg-secondary' : 'bg-gray-200'}`} />
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${
                        step === 2 ? 'bg-primary text-primary-foreground' : 'bg-gray-200 text-gray-500'
                      }`}
                    >
                      2
                    </div>
                  </div>

                  {step === 1 ? (
                    <form onSubmit={handleSendCode} className="space-y-6" noValidate>
                      <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-4">
                        <p className="text-sm text-gray-700">
                          Para completar la migración de tu cuenta, necesitamos vincular un correo electrónico real.
                          Después podrás entrar con ese correo o con tu número de distribuidor, y con él recuperas tu
                          contraseña si la olvidas.
                        </p>
                      </div>

                      {/* Con Google no hay que teclear el correo ni esperar el código */}
                      <GoogleSignInButton
                        text="continue_with"
                        onCredential={handleGoogleLinkEmail}
                        disabled={isLoading}
                        dividerLabel="o escribe tu correo y recibe un código"
                        dividerPosition="below"
                      />

                      <div className="space-y-1.5">
                        <Label htmlFor="link-email">Correo electrónico</Label>
                        <div className="relative">
                          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                            <EnvelopeIcon className="h-4 w-4" />
                          </span>
                          <Input
                            id="link-email"
                            type="email"
                            placeholder="tu@email.com"
                            value={email}
                            onChange={(e) => {
                              setEmail(e.target.value);
                              setEmailError('');
                            }}
                            autoComplete="email"
                            disabled={isLoading}
                            autoFocus
                            className="pl-9"
                            aria-invalid={emailError ? true : undefined}
                          />
                        </div>
                        {emailError && <p className="text-sm text-destructive">{emailError}</p>}
                      </div>

                      <Button
                        type="submit"
                        size="lg"
                        className="h-12 w-full text-base font-semibold"
                        disabled={isLoading}
                      >
                        {isLoading ? 'Enviando código...' : 'Enviar código de verificación'}
                      </Button>
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyCode} className="space-y-6" noValidate>
                      <div className="space-y-2 rounded-2xl border border-green-100 bg-green-50/50 p-4 text-sm text-gray-700">
                        <p>
                          Enviamos un código de 6 dígitos a{' '}
                          <span className="break-all font-semibold text-primary">{pending.codeSentTo}</span>. Si no lo
                          ves, búscalo en correo no deseado.
                        </p>
                        <p>
                          Puedes salir a ver tu correo: si esta pantalla se cierra, vuelve a abrir la página y seguirás
                          aquí mismo.
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="link-code">Código de verificación</Label>
                        {/* Un solo campo: deja pegar el código y que el teléfono lo sugiera */}
                        <Input
                          id="link-code"
                          ref={codeRef}
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          placeholder="000000"
                          value={code}
                          onChange={(e) => {
                            setCode(onlyCodeDigits(e.target.value));
                            setCodeError('');
                          }}
                          disabled={isLoading}
                          className="h-14 text-center font-mono text-2xl font-bold tracking-[0.4em] placeholder:font-normal placeholder:text-gray-300 md:text-2xl"
                          aria-invalid={codeError ? true : undefined}
                          aria-describedby={codeError ? 'link-code-error' : undefined}
                        />
                        {codeError && (
                          <p id="link-code-error" role="alert" className="text-center text-sm text-destructive">
                            {codeError}
                          </p>
                        )}
                      </div>

                      <Button
                        type="submit"
                        size="lg"
                        className="h-12 w-full text-base font-semibold"
                        disabled={isLoading || code.length !== CODE_LENGTH}
                      >
                        {isLoading ? 'Un momento...' : 'Verificar y continuar'}
                      </Button>

                      <div className="grid gap-2 sm:grid-cols-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => void sendCode(pending.codeSentTo ?? email, true)}
                          disabled={isLoading || wait > 0}
                        >
                          <ArrowPathIcon className="h-4 w-4" />
                          {wait > 0 ? `Reenviar en ${wait} s` : 'Reenviar código'}
                        </Button>
                        <Button type="button" variant="outline" onClick={handleChangeEmail} disabled={isLoading}>
                          <EnvelopeIcon className="h-4 w-4" />
                          Cambiar correo
                        </Button>
                      </div>

                      <GoogleSignInButton
                        text="continue_with"
                        onCredential={handleGoogleLinkEmail}
                        disabled={isLoading}
                        dividerLabel="¿no te llega el código?"
                      />
                    </form>
                  )}

                  <div className="mt-6 text-center">
                    <button
                      type="button"
                      onClick={() => leave(false)}
                      className="inline-flex items-center gap-1 text-sm font-medium text-gray-500 transition-colors hover:text-primary"
                      disabled={isLoading}
                    >
                      <ArrowLeftIcon className="h-4 w-4" />
                      {step === 1 ? 'Volver al inicio de sesión' : 'Entrar con otra cuenta'}
                    </button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
