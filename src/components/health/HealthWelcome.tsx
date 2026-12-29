'use client';

// HealthWelcome — Entrada de la Evaluación de salud: quién atiende (si la liga trae a un
// distribuidor), qué va a pasar y la casilla del aviso. Sin la casilla no se empieza: las
// respuestas hablan de la salud de la persona (el API también lo exige).

import { useId, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  ArrowPathIcon,
  ClipboardDocumentListIcon,
  ClockIcon,
  ListBulletIcon,
  SparklesIcon,
  UserCircleIcon,
} from '@heroicons/react/24/outline';
import { Button } from '@/components/ui';
import { Checkbox } from '@/components/ui/checkbox';
import type { StoredEvaluation } from '@/lib/health/purchase';
import type { QuizSponsor } from '@/types/quiz';

interface HealthWelcomeProps {
  sponsor: QuizSponsor | null;
  onStart: () => void;
  onResume?: () => void;
  /** Abre los resultados de la evaluación terminada que quedó guardada en este navegador. */
  onViewResults?: () => void;
  /** En qué quedó la evaluación guardada en este navegador (decide qué enlace se ofrece). */
  storedEvaluation: StoredEvaluation;
  isLoading: boolean;
}

export function HealthWelcome({
  sponsor,
  onStart,
  onResume,
  onViewResults,
  storedEvaluation,
  isLoading,
}: HealthWelcomeProps) {
  const t = useTranslations('health.welcome');
  const consentId = useId();
  const [accepted, setAccepted] = useState(false);
  const [showHint, setShowHint] = useState(false);

  const handleStart = () => {
    if (!accepted) {
      setShowHint(true);
      return;
    }
    onStart();
  };

  const features = [
    { Icon: ClockIcon, label: t('feat1') },
    { Icon: ListBulletIcon, label: t('feat2') },
    { Icon: SparklesIcon, label: t('feat3') },
  ];

  return (
    <div className="mx-auto max-w-2xl">
      <p className="text-sm font-semibold uppercase tracking-wide text-primary/80">{t('eyebrow')}</p>
      <h1 className="mt-2 text-balance text-4xl font-bold leading-tight tracking-tight text-primary sm:text-5xl">
        {t('title')}
      </h1>
      <p className="mt-4 max-w-[60ch] text-lg leading-relaxed text-gray-600">{t('subtitle')}</p>

      {sponsor?.displayName && (
        <p className="mt-6 inline-flex items-center gap-2 rounded-full bg-secondary/60 px-4 py-2 text-sm font-medium text-primary">
          <UserCircleIcon className="h-5 w-5" aria-hidden="true" />
          {t('attendedBy', { name: sponsor.displayName })}
        </p>
      )}

      <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-gray-700">
        {features.map(({ Icon, label }) => (
          <li key={label} className="inline-flex items-center gap-2">
            <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
            {label}
          </li>
        ))}
      </ul>

      {/* Aviso: casilla obligatoria */}
      <div className="mt-8 rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex items-start gap-3">
          <Checkbox
            id={consentId}
            checked={accepted}
            onCheckedChange={(value) => {
              setAccepted(value === true);
              if (value === true) setShowHint(false);
            }}
            aria-describedby={`${consentId}-note`}
            className="mt-0.5 size-5"
          />
          <label htmlFor={consentId} className="cursor-pointer text-sm leading-relaxed text-gray-800">
            {t.rich('consentLabel', {
              privacy: (chunks) => (
                <Link
                  href="/privacidad"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary underline underline-offset-2"
                >
                  {chunks}
                </Link>
              ),
            })}
          </label>
        </div>
        <p id={`${consentId}-note`} className="mt-3 pl-8 text-xs leading-relaxed text-gray-500">
          {t('consentNote')}
        </p>
      </div>

      <div className="mt-6 flex flex-col items-start gap-3">
        <Button size="xl" onClick={handleStart} disabled={isLoading} aria-disabled={!accepted || isLoading}>
          {isLoading ? t('starting') : t('start')}
        </Button>
        <p aria-live="polite" className={`text-sm text-red-600 ${showHint && !accepted ? '' : 'sr-only'}`}>
          {showHint && !accepted ? t('consentRequired') : ''}
        </p>

        {storedEvaluation === 'in_progress' && onResume && (
          <button
            type="button"
            onClick={onResume}
            disabled={isLoading}
            className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline disabled:opacity-50"
          >
            <ArrowPathIcon className="h-4 w-4" aria-hidden="true" />
            {t('resume')}
          </button>
        )}

        {/* Una evaluación terminada no se continúa: se vuelven a abrir sus resultados. */}
        {storedEvaluation === 'completed' && onViewResults && (
          <button
            type="button"
            onClick={onViewResults}
            disabled={isLoading}
            className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline disabled:opacity-50"
          >
            <ClipboardDocumentListIcon className="h-4 w-4" aria-hidden="true" />
            {t('viewResults')}
          </button>
        )}
      </div>
    </div>
  );
}
