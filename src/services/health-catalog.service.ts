// services/health-catalog.service.ts — Admin › Evaluación de salud (permiso quiz:manage).
import api from '@/lib/axios';
import type {
  HealthCatalogBulkResult,
  HealthCatalogBulkRow,
  HealthCatalogInput,
  HealthCatalogRow,
  HealthEvalStatus,
  HealthPreviewInput,
  HealthPreviewResult,
  HealthProductOption,
  HealthQuestion,
} from '@/types/health-catalog';

const BASE = '/quiz/admin/health-catalog';

class HealthCatalogService {
  async getStatus(): Promise<HealthEvalStatus> {
    const response = await api.get<HealthEvalStatus>(`${BASE}/status`);
    return response.data;
  }

  async getQuestions(): Promise<HealthQuestion[]> {
    const response = await api.get<HealthQuestion[]>(`${BASE}/questions`);
    return response.data;
  }

  async list(countryId: string): Promise<HealthCatalogRow[]> {
    const response = await api.get<HealthCatalogRow[]>(BASE, { params: { countryId } });
    return response.data;
  }

  /** Productos que aún no están en el catálogo (mínimo 2 letras; máximo 25 resultados). */
  async searchProducts(search: string): Promise<HealthProductOption[]> {
    const response = await api.get<HealthProductOption[]>(`${BASE}/products`, { params: { search } });
    return response.data;
  }

  /** Alta o cambio: el API reemplaza el renglón completo con lo que se mande. */
  async save(productId: string, input: HealthCatalogInput): Promise<void> {
    await api.put(`${BASE}/${productId}`, input);
  }

  /** Lo saca del catálogo (deja de recomendarse). No toca el producto. */
  async remove(productId: string): Promise<void> {
    await api.delete(`${BASE}/${productId}`);
  }

  /** Carga por lista: todo o nada (con un error no se guarda ningún renglón). */
  async bulk(rows: HealthCatalogBulkRow[]): Promise<HealthCatalogBulkResult> {
    const response = await api.post<HealthCatalogBulkResult>(`${BASE}/bulk`, { rows });
    return response.data;
  }

  /** Prueba un perfil de respuestas. No guarda nada; con `useAi` consulta a la IA (tiene costo). */
  async preview(input: HealthPreviewInput): Promise<HealthPreviewResult> {
    const response = await api.post<HealthPreviewResult>('/quiz/admin/health-preview', input, {
      // La IA puede tardar: más que el tope del servidor para esa consulta.
      timeout: 90000,
    });
    return response.data;
  }
}

export const healthCatalogService = new HealthCatalogService();
