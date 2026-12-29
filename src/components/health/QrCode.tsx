'use client';

// QrCode — Código QR dibujado en la propia página (lib/qr/qr-encode). No se pide a ningún
// servicio externo: la liga del distribuidor no sale del navegador.

import { useMemo } from 'react';
import { encodeQr, qrSvgPath, QR_QUIET_ZONE, type QrCode as QrData } from '@/lib/qr/qr-encode';

function safeEncode(value: string): QrData | null {
  if (!value) return null;
  try {
    return encodeQr(value);
  } catch {
    return null; // texto demasiado largo: quien llama muestra su aviso
  }
}

export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  const qr = useMemo(() => safeEncode(value), [value]);
  if (!qr) return null;
  const n = qr.size + QR_QUIET_ZONE * 2;
  return (
    <svg
      viewBox={`0 0 ${n} ${n}`}
      role="img"
      aria-label={label}
      className={className}
      shapeRendering="crispEdges"
    >
      <rect width={n} height={n} fill="#ffffff" />
      <path d={qrSvgPath(qr.matrix)} fill="#000000" />
    </svg>
  );
}

/**
 * Descarga el QR como PNG (para imprimir o mandar). Devuelve false si no se pudo generar.
 * `pixels` es el lado aproximado; cada módulo mide un número entero de píxeles para que
 * los bordes queden nítidos.
 */
export function downloadQrPng(value: string, fileName: string, pixels = 1024): boolean {
  const qr = safeEncode(value);
  if (!qr || typeof document === 'undefined') return false;
  const modules = qr.size + QR_QUIET_ZONE * 2;
  const scale = Math.max(1, Math.floor(pixels / modules));
  const side = modules * scale;
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, side, side);
  ctx.fillStyle = '#000000';
  qr.matrix.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) ctx.fillRect((x + QR_QUIET_ZONE) * scale, (y + QR_QUIET_ZONE) * scale, scale, scale);
    });
  });
  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  return true;
}
