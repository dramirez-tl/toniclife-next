'use client';

// Datos Fiscales es una pantalla de CAPTURA (alta y edición del padrón fiscal):
// pide billing:manage, igual que sus escrituras en el API. Con solo
// billing:read (consulta de facturas; Operaciones, 14-dic-2026, mig 236) no se
// ofrece: mostraría formularios que el servidor rechaza al guardar. A quien ya
// operaba la facturación no le cambia nada (todos tienen billing:manage).

import { PermissionGuard } from '@/components/auth';

export default function DatosFiscalesLayout({ children }: { children: React.ReactNode }) {
  return <PermissionGuard permissions={['billing:manage']}>{children}</PermissionGuard>;
}
