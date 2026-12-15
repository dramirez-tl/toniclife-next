// customer-succession.service.ts — Sucesión de titular de un número de
// distribuidor. API: /customers/:id/succession… (permiso customers:succession).

import api from '@/lib/axios';
import type {
  SuccessionFileUrl,
  SuccessionHistoryItem,
  SuccessionPreview,
  SuccessionResult,
} from '@/types/customer-succession';

class CustomerSuccessionService {
  private readonly basePath = '/customers';

  /** GET /customers/:id/succession/preview — qué tiene la ficha, qué se quitaría y qué lo impide. */
  async preview(customerId: string): Promise<SuccessionPreview> {
    const { data } = await api.get<SuccessionPreview>(
      `${this.basePath}/${encodeURIComponent(customerId)}/succession/preview`,
    );
    return data;
  }

  /** GET /customers/:id/successions — sucesiones ya aplicadas a ese número. */
  async list(customerId: string): Promise<SuccessionHistoryItem[]> {
    const { data } = await api.get<SuccessionHistoryItem[]>(
      `${this.basePath}/${encodeURIComponent(customerId)}/successions`,
    );
    return data;
  }

  /** GET /customers/:id/successions/:successionId/file-url — enlace temporal (15 min) al expediente. */
  async fileUrl(customerId: string, successionId: string): Promise<SuccessionFileUrl> {
    const { data } = await api.get<SuccessionFileUrl>(
      `${this.basePath}/${encodeURIComponent(customerId)}/successions/${encodeURIComponent(successionId)}/file-url`,
    );
    return data;
  }

  /** POST /customers/:id/succession (multipart: la captura + el expediente en `file`). */
  async apply(
    customerId: string,
    form: FormData,
    onProgress?: (percent: number) => void,
  ): Promise<SuccessionResult> {
    const { data } = await api.post<SuccessionResult>(
      `${this.basePath}/${encodeURIComponent(customerId)}/succession`,
      form,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: onProgress
          ? (evt) => {
              const total = evt.total ?? 0;
              if (total > 0) onProgress(Math.round((evt.loaded / total) * 100));
            }
          : undefined,
      },
    );
    return data;
  }
}

export const customerSuccessionService = new CustomerSuccessionService();
