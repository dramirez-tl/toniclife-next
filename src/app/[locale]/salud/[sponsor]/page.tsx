// Evaluación de salud por la liga de un distribuidor — /{idioma}-{país}/salud/{número}.
// El número se valida en el API (distribuidor activo); si no lo es, la evaluación sigue
// sin distribuidor. Estas páginas NO se indexan: hay una por distribuidor y todas dicen lo mismo.

import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { HealthEvaluation } from '@/components/health/HealthEvaluation';
import { routing } from '@/i18n/routing';

interface PageProps {
  params: Promise<{ locale: string; sponsor: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!routing.locales.includes(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'health.meta' });
  return {
    title: t('title'),
    description: t('description'),
    robots: { index: false, follow: false },
  };
}

export default async function HealthEvaluationSponsorPage({ params }: PageProps) {
  const { locale, sponsor } = await params;
  if (routing.locales.includes(locale)) setRequestLocale(locale);
  return <HealthEvaluation sponsorParam={sponsor} />;
}
