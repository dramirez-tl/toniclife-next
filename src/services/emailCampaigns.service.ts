import api from '@/lib/axios';
import { uploadToSignedUrl } from '@/services/materials.service';
import type {
  EmailAudiencePreview,
  EmailCampaign,
  EmailCampaignButton,
  EmailCampaignDetail,
  EmailCampaignForm,
  EmailTestResult,
} from '@/types/emailCampaign';

class EmailCampaignsService {
  private basePath = '/email-campaigns';

  async getAll(): Promise<EmailCampaign[]> {
    const { data } = await api.get<EmailCampaign[]>(this.basePath);
    return data;
  }

  async getOne(id: string): Promise<EmailCampaignDetail> {
    const { data } = await api.get<EmailCampaignDetail>(`${this.basePath}/${id}`);
    return data;
  }

  async create(name: string): Promise<EmailCampaignDetail> {
    const { data } = await api.post<EmailCampaignDetail>(this.basePath, { name });
    return data;
  }

  async update(id: string, form: EmailCampaignForm): Promise<EmailCampaignDetail> {
    const { data } = await api.patch<EmailCampaignDetail>(`${this.basePath}/${id}`, form);
    return data;
  }

  async remove(id: string): Promise<void> {
    await api.delete(`${this.basePath}/${id}`);
  }

  async uploadImage(id: string, file: File): Promise<EmailCampaignDetail> {
    const body = new FormData();
    body.append('image', file);
    const { data } = await api.post<EmailCampaignDetail>(`${this.basePath}/${id}/image`, body, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  }

  /** Sube el archivo directo al almacén y devuelve los datos del botón que lo descarga. */
  async uploadFile(
    id: string,
    file: File,
    mimeType: string,
    onProgress?: (percent: number) => void,
  ): Promise<Pick<EmailCampaignButton, 'filePath' | 'fileName' | 'fileSize'>> {
    const { data: signed } = await api.post<{
      uploadUrl: string;
      filePath: string;
      requiredHeaders: Record<string, string>;
    }>(`${this.basePath}/${id}/files`, { originalName: file.name.slice(-200), mimeType, size: file.size });
    await uploadToSignedUrl(signed.uploadUrl, file, signed.requiredHeaders, onProgress);
    return { filePath: signed.filePath, fileName: file.name.slice(-200), fileSize: file.size };
  }

  async sendTest(id: string, emails: string[]): Promise<EmailTestResult> {
    const { data } = await api.post<EmailTestResult>(`${this.basePath}/${id}/test`, { emails });
    return data;
  }

  async getAudience(id: string): Promise<EmailAudiencePreview> {
    const { data } = await api.get<EmailAudiencePreview>(`${this.basePath}/${id}/audience`);
    return data;
  }

  async launch(id: string, confirmedTotal: number, scheduledAt?: string): Promise<EmailCampaignDetail> {
    const { data } = await api.post<EmailCampaignDetail>(`${this.basePath}/${id}/send`, { confirmedTotal, scheduledAt });
    return data;
  }

  async move(id: string, action: 'pause' | 'resume' | 'cancel'): Promise<EmailCampaignDetail> {
    const { data } = await api.post<EmailCampaignDetail>(`${this.basePath}/${id}/${action}`);
    return data;
  }
}

export const emailCampaignsService = new EmailCampaignsService();
