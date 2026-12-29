// Evaluación de salud — /{idioma}-{país}/salud (sin distribuidor).
// La liga de un distribuidor es /{idioma}-{país}/salud/{número} (ver `[sponsor]/page.tsx`).
// La página es la misma; aquí solo viven los metadatos (título por idioma, canónica y hreflang).

import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { HealthEvaluation } from '@/components/health/HealthEvaluation';
import { routing } from '@/i18n/routing';
import { fetchStorefrontAccess } from '@/lib/storefront/access';
import { buildAlternates, canonicalFor } from '@/lib/storefront/seo';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!routing.locales.includes(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'health.meta' });
  const base: Metadata = { title: t('title'), description: t('description') };
  // Tienda solo para distribuidores: la evaluación vive detrás del login, igual que /quiz.
  if ((await fetchStorefrontAccess()).membersOnly) {
    return { ...base, robots: { index: false, follow: false } };
  }
  return {
    ...base,
    alternates: {
      canonical: canonicalFor(locale, '/salud'),
      languages: buildAlternates({ path: '/salud' }),
    },
  };
}

export default async function HealthEvaluationPage({ params }: PageProps) {
  const { locale } = await params;
  if (routing.locales.includes(locale)) setRequestLocale(locale);
  return <HealthEvaluation />;
}
