'use client';

// Comercial › Correos › un correo: se prepara mientras es borrador; después, sus resultados.

import { useParams } from 'next/navigation';
import { Skeleton } from '@/components/ui/skeleton';
import { useEmailCampaign } from '@/hooks/useEmailCampaigns';
import { CampaignEditor } from '../components/CampaignEditor';
import { CampaignResults } from '../components/CampaignResults';
import { CorreosShell, LoadError } from '../components/CorreosShell';

export default function CorreoPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, refetch } = useEmailCampaign(id);

  if (!data) {
    return (
      <CorreosShell back title="Correo" subtitle="">
        {error ? <LoadError error={error} onRetry={() => void refetch()} /> : <Skeleton className="h-96 w-full" />}
      </CorreosShell>
    );
  }
  return data.status === 'draft' ? <CampaignEditor key={data.id} campaign={data} /> : <CampaignResults campaign={data} />;
}
