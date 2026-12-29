// quiz.ts - TypeScript types for Health Quiz API
// Ref: TONIC_LIFE_2.0_MASTER.md - Sección 7 Health Quiz

// ================================
// ENUMS
// ================================

export enum QuizLanguage {
  ES = 'es',
  EN = 'en',
}

export enum QuizGender {
  MALE = 'male',
  FEMALE = 'female',
  OTHER = 'other',
}

export enum QuestionType {
  SINGLE = 'single',
  MULTIPLE = 'multiple',
}

export enum QuizStatus {
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  ABANDONED = 'abandoned',
}

export enum QuizSource {
  DIRECT = 'direct',
  REFERRAL_LINK = 'referral_link',
  QR_CODE = 'qr_code',
  SOCIAL_MEDIA = 'social_media',
}

// ================================
// QUESTION & OPTIONS
// ================================

export interface QuizOption {
  id: string;
  value: string;
  label: string;
  description?: string;
  iconName?: string;
  colorHex?: string;
}

export interface QuizQuestion {
  id: string;
  questionNumber: number;
  questionKey: string;
  questionText: string;
  description?: string;
  questionType: QuestionType;
  isRequired: boolean;
  iconName?: string;
  category?: string;
  options: QuizOption[];
}

// ================================
// SESSION & ANSWERS
// ================================

export interface QuizSession {
  sessionToken: string;
  status: QuizStatus;
  currentStep: number;
  totalSteps: number;
  startedAt: string;
  completedAt?: string;
  answeredQuestions: number;
  gender?: QuizGender;
  referralCode?: string;
}

export interface QuizAnswer {
  questionKey: string;
  answerValue: string;
  answerLabel?: string;
}

// ================================
// RECOMMENDATIONS
// ================================

export interface ProductRecommendation {
  productId: string;
  productName: string;
  productSlug: string;
  productImage?: string;
  price: number;
  originalPrice?: number;
  /** Moneda del precio (del país de la sesión). Default MXN. */
  currencyCode?: string;
  score: number;
  matchedRules: number;
  priority: number;
  reason: string;
  categoryName?: string;
  // ── Evaluación de salud (motor nuevo; ausentes en el quiz anterior) ──
  /** 'top' = una de las 3 opciones; 'also' = «también te puede interesar». */
  tier?: 'top' | 'also';
  /** Quién eligió el producto: la IA o el respaldo por puntaje. */
  source?: 'ai' | 'fallback';
  groupKey?: string;
  /** Nombre del producto sin el sabor (ej. «24 Shake»). */
  groupName?: string;
  /** Sabor o presentación del producto mostrado. */
  variantLabel?: string;
  /** Quien mira puede comprarlo en la tienda; false = «modo recomendación». */
  canBuy?: boolean;
  /** Los sabores del mismo producto (incluye el mostrado). */
  variants?: HealthVariant[];
}

/** Un sabor o presentación de un producto recomendado. */
export interface HealthVariant {
  productId: string;
  productSlug: string;
  productName: string;
  variantLabel?: string;
  productImage?: string;
  price: number;
  currencyCode: string;
  canBuy: boolean;
}

/** Distribuidor de la liga: solo nombre de pila e inicial. */
export interface QuizSponsor {
  number: string;
  displayName: string;
}

export type QuizAnalysisStatus = 'analyzing' | 'ready';

/** `GET /quiz/config`: qué versión de la evaluación atiende el ambiente. */
export interface QuizConfig {
  healthEnabled: boolean;
}

/** `GET /quiz/sponsor/:number`. */
export interface SponsorLookup {
  valid: boolean;
  number?: string;
  displayName?: string;
}

export interface QuizResultSummary {
  totalQuestions: number;
  answeredQuestions: number;
  gender?: QuizGender;
  healthCategories: string[];
  mainGoals: string[];
}

export interface QuizResult {
  sessionToken: string;
  status: QuizStatus;
  completedAt?: string;
  recommendations: ProductRecommendation[];
  /** Resumen del perfil de salud redactado por la IA (idioma de la sesión). */
  aiSummary?: string;
  summary?: QuizResultSummary;
  referralCode?: string;
  // ── Evaluación de salud ──
  engine?: 'health';
  analysisStatus?: QuizAnalysisStatus;
  sponsor?: QuizSponsor;
  /** País de la sesión (MX, US, CO, GT). */
  countryCode?: string;
}

// ================================
// API INPUT DTOs
// ================================

export interface StartQuizInput {
  referralCode?: string;
  source?: QuizSource;
  language?: QuizLanguage;
  /** País de la tienda (locale) — filtra candidatos por almacén/stock/precio del país. */
  countryId?: string;
  /** País por código (Evaluación de salud): se manda siempre, aunque el catálogo de países no haya cargado. */
  countryCode?: string;
  /** Evaluación de salud: la persona aceptó el aviso (obligatorio para empezar). */
  consentAccepted?: boolean;
  /** Versión del texto que aceptó. */
  consentVersion?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
}

export interface SubmitAnswerInput {
  sessionToken: string;
  questionKey: string;
  answerValue: string;
  answerLabel?: string;
}

export interface SubmitMultipleAnswerInput {
  sessionToken: string;
  questionKey: string;
  answerValues: string[];
  answerLabels?: string[];
}

export interface SetGenderInput {
  sessionToken: string;
  gender: QuizGender;
}

export interface SetGuestInfoInput {
  sessionToken: string;
  email: string;
  name?: string;
  phone?: string;
}

export interface TrackCartAddInput {
  sessionToken: string;
  productId: string;
}

export interface TrackPurchaseInput {
  sessionToken: string;
  productIds: string[];
}

// ================================
// API RESPONSE DTOs
// ================================

export interface StartQuizResponse {
  sessionToken: string;
  totalSteps: number;
  currentStep: number;
  firstQuestion: QuizQuestion;
  engine?: 'health';
  sponsor?: QuizSponsor;
}

export interface AnswerResponse {
  success: boolean;
  currentStep: number;
  totalSteps: number;
  isComplete: boolean;
  nextQuestion?: QuizQuestion;
  /** Evaluación de salud: la última respuesta deja el análisis corriendo aparte. */
  analysisStatus?: QuizAnalysisStatus;
}

export interface GenderResponse {
  success: boolean;
  gender: QuizGender;
  totalSteps: number;
}

export interface GuestInfoResponse {
  success: boolean;
  email: string;
  name?: string;
}

export interface QuizStatusResponse {
  sessionToken: string;
  status: QuizStatus;
  currentStep: number;
  totalSteps: number;
  startedAt: string;
  completedAt?: string;
  answeredQuestions: number;
  gender?: QuizGender;
  referralCode?: string;
  engine?: 'health';
  analysisStatus?: QuizAnalysisStatus;
}

export interface TrackResponse {
  success: boolean;
}

// ================================
// UI STATE TYPES
// ================================

export interface QuizState {
  sessionToken: string | null;
  currentStep: number;
  totalSteps: number;
  currentQuestion: QuizQuestion | null;
  answers: Record<string, string | string[]>;
  gender: QuizGender | null;
  isComplete: boolean;
  isLoading: boolean;
  error: string | null;
}

export interface QuizProgress {
  current: number;
  total: number;
  percentage: number;
}
