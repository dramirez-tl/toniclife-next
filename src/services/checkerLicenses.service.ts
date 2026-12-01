// checkerLicenses.service.ts - Licencias de los checadores de asistencia (Admin › Sistemas ›
// Checadores). El checador (app en tableta Android) se activa con una licencia, igual que una
// caja del punto de venta, pero se administra aparte: su propio tipo y su propio permiso
// (checker_licenses:manage). Estas rutas solo ven y tocan licencias de checador.

import api from '@/lib/axios';
import type {
  CreateCheckerLicenseDto,
  PosLicense,
  RevokePosLicenseDto,
  UpdatePosLicenseDto,
} from '@/types/posLicense';

class CheckerLicensesService {
  async getAll(): Promise<PosLicense[]> {
    const response = await api.get<PosLicense[]>('/checker-licenses');
    return response.data;
  }

  /** Sin `branchId` la licencia es del checador de oficinas (sucursal Corporativo). */
  async create(dto: CreateCheckerLicenseDto): Promise<PosLicense> {
    const response = await api.post<PosLicense>('/checker-licenses', dto);
    return response.data;
  }

  async update(id: string, dto: UpdatePosLicenseDto): Promise<PosLicense> {
    const response = await api.patch<PosLicense>(`/checker-licenses/${id}`, dto);
    return response.data;
  }

  /** Cancela la licencia: el checador se cierra solo y la clave ya no sirve. */
  async revoke(id: string, dto?: RevokePosLicenseDto): Promise<PosLicense> {
    const response = await api.patch<PosLicense>(`/checker-licenses/${id}/revoke`, dto ?? {});
    return response.data;
  }

  /** Libera la licencia de la tableta donde está activa, para usarla en otra. */
  async unbind(id: string): Promise<PosLicense> {
    const response = await api.patch<PosLicense>(`/checker-licenses/${id}/unbind`);
    return response.data;
  }

  /**
   * Enciende o apaga el reconocimiento de rostro (Amazon Rekognition) de ESE checador. El
   * checador se entera en su siguiente señal (menos de un minuto), sin cerrarlo.
   */
  async setFaceRecognition(id: string, enabled: boolean): Promise<void> {
    await api.patch(`/checker-licenses/${id}/face-recognition`, { enabled });
  }
}

export const checkerLicensesService = new CheckerLicensesService();
