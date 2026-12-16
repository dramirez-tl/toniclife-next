// accessSupport.service.ts - Soporte de acceso (Admin › Soporte de acceso). El API nunca devuelve
// códigos, enlaces ni contraseñas: solo dice si ya se enviaron.

import api from '@/lib/axios';
import type {
  AddSupportCaseDto,
  CallOutcome,
  FinishCallDto,
  SupportCaseDetail,
  SupportCaseList,
  SupportListParams,
  UpdateSupportCaseDto,
  UpdateSupportContactDto,
} from '@/types/accessSupport';

const BASE = '/access-support/cases';

class AccessSupportService {
  async list(params: SupportListParams): Promise<SupportCaseList> {
    const { data } = await api.get<SupportCaseList>(BASE, { params });
    return data;
  }

  async detail(customerId: string): Promise<SupportCaseDetail> {
    const { data } = await api.get<SupportCaseDetail>(`${BASE}/${customerId}`);
    return data;
  }

  async add(dto: AddSupportCaseDto): Promise<SupportCaseDetail> {
    const { data } = await api.post<SupportCaseDetail>(BASE, dto);
    return data;
  }

  async update(customerId: string, dto: UpdateSupportCaseDto): Promise<SupportCaseDetail> {
    const { data } = await api.patch<SupportCaseDetail>(`${BASE}/${customerId}`, dto);
    return data;
  }

  /** Registra la llamada y, si contestó, deja el caso completado o pendiente. */
  async finishCall(customerId: string, { result, note, followUpAt }: FinishCallDto): Promise<SupportCaseDetail> {
    const answered = result === 'entered' || result === 'still_pending';
    const outcome: CallOutcome = answered ? 'answered' : result;
    const { data } = await api.post<SupportCaseDetail>(`${BASE}/${customerId}/calls`, { outcome, note, followUpAt });
    const status = result === 'entered' ? 'done' : 'pending';
    return data.status === status ? data : this.update(customerId, { status });
  }

  /** Las tres siguientes exigen haber confirmado que se habla con el titular. */
  async updateContact(customerId: string, dto: UpdateSupportContactDto): Promise<SupportCaseDetail> {
    const { data } = await api.patch<SupportCaseDetail>(`${BASE}/${customerId}/contact`, {
      ...dto,
      identityConfirmed: true,
    });
    return data;
  }

  async sendLink(customerId: string): Promise<SupportCaseDetail> {
    const { data } = await api.post<SupportCaseDetail>(`${BASE}/${customerId}/link`, { identityConfirmed: true });
    return data;
  }

  async sendCode(customerId: string): Promise<SupportCaseDetail> {
    const { data } = await api.post<SupportCaseDetail>(`${BASE}/${customerId}/code`, { identityConfirmed: true });
    return data;
  }

  async unlock(customerId: string): Promise<SupportCaseDetail> {
    const { data } = await api.post<SupportCaseDetail>(`${BASE}/${customerId}/unlock`);
    return data;
  }
}

export const accessSupportService = new AccessSupportService();
