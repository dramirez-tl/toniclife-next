'use client';

import { PermissionGuard } from '@/components/auth';

export default function MateriaPrimaLayout({ children }: { children: React.ReactNode }) {
  return <PermissionGuard permissions={['raw_materials:read']}>{children}</PermissionGuard>;
}
