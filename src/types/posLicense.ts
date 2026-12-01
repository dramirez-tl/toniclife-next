// Types para licencias POS (terminales Electron)

export type PosLicenseStatus = 'inactive' | 'active' | 'revoked';

export interface PosLicenseHardwareInfo {
  hostname?: string;
  cpuModel?: string;
  osPlatform?: string;
  osRelease?: string;
  primaryMac?: string;
  totalMemoryGb?: number;
  cpuCount?: number;
  [key: string]: unknown;
}

export interface PosLicense {
  id: string;
  licenseKey: string;
  branchId: string;
  branchName?: string;
  branchCode?: string;
  label?: string;
  status: PosLicenseStatus;
  /** Liberada individualmente para pruebas (opera aunque el POS global esté bloqueado). */
  operationsReleased: boolean;
  /** Facturación en v2 (Facturama) habilitada en esta terminal. Default
   *  APAGADO (fail-closed, migración 139): la terminal oculta "Requiere
   *  factura" y el API rechaza timbrar sus ventas porque la factura se sigue
   *  emitiendo en el sistema anterior. Se enciende sucursal por sucursal
   *  desde /admin/sistema cuando esa sucursal deja de facturar en el legacy. */
  invoicingEnabled: boolean;
  /** Checador de asistencia habilitado en esta terminal. Default apagado
   *  (fail-closed): el POS oculta el botón "Checador" y el API rechaza los
   *  registros de la terminal hasta que Sistemas lo prenda (rollout terminal
   *  por terminal). No depende de que la terminal esté liberada. */
  attendanceEnabled?: boolean;
  /** El Checador de esta caja reconoce por el rostro (apagado por omisión). */
  faceRecognitionEnabled?: boolean;
  /** Tipo de dispositivo: caja del punto de venta o checador de asistencia. Ausente = API anterior (caja). */
  kind?: 'pos' | 'checador';
  /** Última versión de la app que reportó el dispositivo (la del checador empieza con "checador-"). */
  appVersion?: string;
  hardwareFingerprint?: string;
  hardwareInfo?: PosLicenseHardwareInfo;
  activatedAt?: string;
  lastSeenAt?: string;
  revokedAt?: string;
  revokedBy?: string;
  revokedReason?: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePosLicenseDto {
  branchId: string;
  label?: string;
  notes?: string;
}

/** Alta de una licencia de checador. Sin `branchId` = "Todos (Corporativo)": el checador de oficinas. */
export interface CreateCheckerLicenseDto {
  branchId?: string;
  label?: string;
  notes?: string;
}

export interface UpdatePosLicenseDto {
  label?: string;
  notes?: string;
}

export interface RevokePosLicenseDto {
  reason?: string;
}
