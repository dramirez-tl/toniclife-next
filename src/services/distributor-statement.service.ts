// distributor-statement.service.ts - Estado de cuenta del distribuidor (Tesorería).
// Backend: GET /mlm/statements/:customerId  (permiso commissions:validate).
// Etapa 1: solo consulta.
import api from '@/lib/api';
import type { DistributorStatement, DistributorStatementQuery } from '@/types/distributor-statement';

class DistributorStatementService {
  /**
   * Lo que el sistema tiene registrado del distribuidor: comisiones por periodo, bonos de
   * inscripción (en el rango `bonusFrom`–`bonusTo`; sin rango, el que decide el servidor) y
   * bono CEDEA, con sus pagos, comprobantes y totales por moneda.
   */
  async get(customerId: string, query: DistributorStatementQuery = {}): Promise<DistributorStatement> {
    const { data } = await api.get<DistributorStatement>(`/mlm/statements/${encodeURIComponent(customerId)}`, {
      params: {
        ...(query.bonusFrom ? { bonusFrom: query.bonusFrom } : {}),
        ...(query.bonusTo ? { bonusTo: query.bonusTo } : {}),
      },
    });
    return data;
  }
}

export const distributorStatementService = new DistributorStatementService();
