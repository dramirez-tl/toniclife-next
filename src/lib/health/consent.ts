// lib/health/consent.ts — Aviso que la persona acepta antes de empezar la Evaluación de salud.
//
// Las respuestas hablan de su salud: sin la casilla marcada el API no abre la evaluación
// (400 CONSENT_REQUIRED). El TEXTO vive en los mensajes (`health.consent.*` en es.json y
// en.json) y la VERSIÓN aquí: se guarda con cada evaluación para saber qué texto aceptó.
//
// ⚠️ Al cambiar el texto del aviso, sube esta versión. El texto vigente es un borrador de
// Sistemas: falta la redacción final de Legal (decisión 2 del plan).
export const HEALTH_CONSENT_VERSION = '2026-12-borrador-1';
