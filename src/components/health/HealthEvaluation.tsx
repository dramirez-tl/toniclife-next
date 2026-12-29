'use client';

// HealthEvaluation — La Evaluación de salud completa: bienvenida con aviso → 10 preguntas →
// «Analizando» → 3 opciones.
//
//   /{idioma}-{país}/salud            sin distribuidor
//   /{idioma}-{país}/salud/{número}   liga de un distribuidor («Te atiende: Nombre A.»)
//
// El interruptor vive en el API (`GET /quiz/config`). Apagado, esta página manda al quiz de
// siempre (`/quiz`) y no pide nada más. Encendido, el número de la liga se valida en el API
// (distribuidor activo), se recuerda 30 días y viaja en la evaluación.
//
// Los resultados sobreviven a salir de la página: quien fue a pagar (o cerró la pestaña) y
// vuelve encuentra sus 3 opciones, no la bienvenida (`shouldRestoreResults`).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Footer, Header } from '@/components/layout';
import { QuizAnalyzing, QuizProgress, QuizQuestion } from '@/components/quiz';
import { Button } from '@/components/ui';
import { Skeleton } from '@/components/ui/skeleton';
import { useRouter } from '@/i18n/routing';
import { useStoreCountry } from '@/hooks/useStoreCountry';
import {
  useHealthResults,
  useQuizAnalysis,
  useQuizConfig,
  useQuizStatus,
  useResumeQuiz,
  useSetGuestInfo,
  useSponsorLookup,
  useStartQuiz,
  useSubmitAnswer,
  useSubmitMultipleAnswer,
} from '@/hooks/useQuiz';
import { HEALTH_CONSENT_VERSION } from '@/lib/health/consent';
import { shouldRestoreResults, storedEvaluationState } from '@/lib/health/purchase';
import { isAnalyzing } from '@/lib/health/results';
import { forgetSponsor, normalizeSponsorNumber, recallSponsor, rememberSponsor } from '@/lib/health/sponsor';
import { quizService } from '@/services/quiz.service';
import { QuizLanguage, QuizSource } from '@/types/quiz';
import type { AnswerResponse, QuizQuestion as QuizQuestionType, QuizSponsor } from '@/types/quiz';
import { HealthResults } from './HealthResults';
import { HealthWelcome } from './HealthWelcome';

type Stage = 'welcome' | 'starting' | 'questions' | 'done';

function errorCode(err: unknown): string | undefined {
  const data = (err as { response?: { data?: { code?: unknown } } } | null)?.response?.data;
  return typeof data?.code === 'string' ? data.code : undefined;
}

export function HealthEvaluation({ sponsorParam }: { sponsorParam?: string }) {
  const t = useTranslations('health.page');
  const router = useRouter();
  const { countryId, countryCode, lang } = useStoreCountry();

  // ── Interruptor ──────────────────────────────────────────────────────────
  const config = useQuizConfig();
  const configSettled = config.isSuccess || config.isError;
  const healthEnabled = config.data?.healthEnabled === true;
  const urlNumber = normalizeSponsorNumber(sponsorParam);

  useEffect(() => {
    // Apagada (o un API que aún no conoce la ruta): el quiz de siempre, conservando la liga.
    if (configSettled && !healthEnabled) {
      router.replace(urlNumber ? `/quiz?ref=${urlNumber}` : '/quiz');
    }
  }, [configSettled, healthEnabled, router, urlNumber]);

  // ── Quién atiende ────────────────────────────────────────────────────────
  // El número de la liga manda; si no trae (o no es de un distribuidor activo), el recordado.
  const [remembered] = useState<QuizSponsor | null>(() => recallSponsor());
  const urlLookup = useSponsorLookup(urlNumber, healthEnabled);
  const urlRejected = !urlNumber || urlLookup.isError || (urlLookup.isSuccess && !urlLookup.data.valid);
  const rememberedNumber = urlRejected && remembered && remembered.number !== urlNumber ? remembered.number : null;
  const rememberedLookup = useSponsorLookup(rememberedNumber, healthEnabled);

  const validated = urlLookup.data?.valid
    ? urlLookup.data
    : rememberedNumber && rememberedLookup.data?.valid
      ? rememberedLookup.data
      : null;
  const validatedNumber = validated?.number ?? null;
  const validatedName = validated?.displayName ?? '';
  const lookedUpSponsor = useMemo<QuizSponsor | null>(
    () => (validatedNumber ? { number: validatedNumber, displayName: validatedName } : null),
    [validatedNumber, validatedName],
  );

  useEffect(() => {
    if (lookedUpSponsor) rememberSponsor(lookedUpSponsor);
  }, [lookedUpSponsor]);

  const rememberedGone = rememberedLookup.isSuccess && !rememberedLookup.data.valid;
  useEffect(() => {
    // El recordado dejó de ser distribuidor activo: ya no se ofrece.
    if (rememberedGone) forgetSponsor();
  }, [rememberedGone]);

  // ── Evaluación ───────────────────────────────────────────────────────────
  const [stage, setStage] = useState<Stage>('welcome');
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [sessionSponsor, setSessionSponsor] = useState<QuizSponsor | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState<QuizQuestionType | null>(null);
  const [currentStep, setCurrentStep] = useState(1);
  const [totalSteps, setTotalSteps] = useState(10);
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [questionHistory, setQuestionHistory] = useState<QuizQuestionType[]>([]);
  // La sesión guardada se lee una vez al montar (en el servidor no hay almacenamiento).
  const [hasStoredSession, setHasStoredSession] = useState<boolean>(() => !!quizService.getStoredSession());

  // ── Resultados que sobreviven a salir de la página ───────────────────────
  // Si la evaluación guardada en este navegador ya terminó, se abren sus resultados en vez
  // de la bienvenida. Deja de aplicar en cuanto la persona pide hacerla otra vez.
  const [storedToken] = useState<string | null>(() => quizService.getStoredSession());
  const [restoreOff, setRestoreOff] = useState(false);
  const [viewStored, setViewStored] = useState(false);
  const restoreToken = healthEnabled && !restoreOff ? storedToken : null;
  const storedStatus = useQuizStatus(restoreToken);
  const storedEvaluation = storedEvaluationState(hasStoredSession, storedStatus.data);
  // Mientras el API dice en qué quedó esa evaluación no se pinta la bienvenida (parpadearía).
  const restoreDeciding = !!restoreToken && stage === 'welcome' && storedStatus.isPending;
  const restored =
    !!restoreToken &&
    stage === 'welcome' &&
    storedStatus.isSuccess &&
    (shouldRestoreResults(storedStatus.data, urlNumber) || (viewStored && storedEvaluation === 'completed'));
  /** La sesión cuyos resultados se muestran: la recuperada o la que se acaba de contestar. */
  const activeToken = restored ? restoreToken : sessionToken;

  const startQuiz = useStartQuiz();
  const resumeQuiz = useResumeQuiz();
  const submitAnswer = useSubmitAnswer();
  const submitMultipleAnswer = useSubmitMultipleAnswer();
  const setGuestInfo = useSetGuestInfo();

  const sponsor = sessionSponsor ?? lookedUpSponsor;

  const handleStart = useCallback(async () => {
    setStage('starting');
    // Si la validación de la liga aún no contesta, se manda el número tal cual: el API lo
    // valida de todos modos y solo lo toma si es de un distribuidor activo.
    const lookupsPending = urlLookup.isFetching || rememberedLookup.isFetching;
    const referralCode =
      lookedUpSponsor?.number ?? (lookupsPending ? (urlNumber ?? remembered?.number) : undefined) ?? undefined;
    try {
      const result = await startQuiz.mutateAsync({
        referralCode,
        source: referralCode ? QuizSource.REFERRAL_LINK : QuizSource.DIRECT,
        language: lang === 'en' ? QuizLanguage.EN : QuizLanguage.ES,
        countryId,
        countryCode,
        consentAccepted: true,
        consentVersion: HEALTH_CONSENT_VERSION,
      });
      setSessionToken(result.sessionToken);
      setSessionSponsor(result.sponsor ?? null);
      setTotalSteps(result.totalSteps);
      setCurrentStep(result.currentStep);
      setCurrentQuestion(result.firstQuestion);
      setAnswers({});
      setQuestionHistory([]);
      setStage('questions');
    } catch (error) {
      const code = errorCode(error);
      toast.error(
        code === 'CONSENT_REQUIRED'
          ? t('consentError')
          : code === 'COUNTRY_NOT_AVAILABLE'
            ? t('countryError')
            : t('startError'),
      );
      setStage('welcome');
    }
  }, [
    countryCode,
    countryId,
    lang,
    lookedUpSponsor,
    remembered,
    rememberedLookup.isFetching,
    startQuiz,
    t,
    urlLookup.isFetching,
    urlNumber,
  ]);

  const handleResume = useCallback(async () => {
    const token = quizService.getStoredSession();
    if (!token) return;
    setStage('starting');
    try {
      const result = await resumeQuiz.mutateAsync(token);
      if (result.engine !== 'health') {
        // Era una sesión del quiz anterior: aquí se empieza de nuevo (con el aviso).
        throw new Error('legacy-session');
      }
      setSessionToken(result.sessionToken);
      setSessionSponsor(result.sponsor ?? null);
      setTotalSteps(result.totalSteps);
      setCurrentStep(result.currentStep);
      setCurrentQuestion(result.firstQuestion);
      setAnswers({});
      setQuestionHistory([]);
      setStage('questions');
      toast.success(t('resumed'));
    } catch {
      quizService.clearSession();
      setHasStoredSession(false);
      toast.error(t('resumeError'));
      setStage('welcome');
    }
  }, [resumeQuiz, t]);

  const afterAnswer = useCallback(
    (result: AnswerResponse) => {
      setCurrentStep(result.currentStep);
      if (result.isComplete) {
        setStage('done');
      } else if (result.nextQuestion) {
        if (currentQuestion) setQuestionHistory((h) => [...h, currentQuestion]);
        setCurrentQuestion(result.nextQuestion);
      }
    },
    [currentQuestion],
  );

  const handleAnswer = useCallback(
    async (questionKey: string, answerValue: string, answerLabel?: string) => {
      if (!sessionToken) return;
      setAnswers((prev) => ({ ...prev, [questionKey]: answerValue }));
      try {
        afterAnswer(await submitAnswer.mutateAsync({ sessionToken, questionKey, answerValue, answerLabel }));
      } catch {
        toast.error(t('answerError'));
      }
    },
    [afterAnswer, sessionToken, submitAnswer, t],
  );

  const handleMultipleAnswer = useCallback(
    async (questionKey: string, answerValues: string[], answerLabels?: string[]) => {
      if (!sessionToken) return;
      setAnswers((prev) => ({ ...prev, [questionKey]: answerValues }));
      try {
        afterAnswer(
          await submitMultipleAnswer.mutateAsync({ sessionToken, questionKey, answerValues, answerLabels }),
        );
      } catch {
        toast.error(t('answerError'));
      }
    },
    [afterAnswer, sessionToken, submitMultipleAnswer, t],
  );

  // Regresa a la pregunta anterior; al re-responder, el API sobreescribe y sigue desde ahí.
  const handlePrevious = useCallback(() => {
    if (questionHistory.length === 0) return;
    setCurrentQuestion(questionHistory[questionHistory.length - 1]);
    setQuestionHistory((h) => h.slice(0, -1));
    setCurrentStep((s) => Math.max(1, s - 1));
  }, [questionHistory]);

  const handleSaveEmail = useCallback(
    async (email: string, name?: string): Promise<boolean> => {
      if (!activeToken) return false;
      try {
        await setGuestInfo.mutateAsync({ sessionToken: activeToken, email, name });
        toast.success(t('infoSaved'));
        return true;
      } catch {
        toast.error(t('infoError'));
        return false;
      }
    },
    [activeToken, setGuestInfo, t],
  );

  const handleRestart = useCallback(() => {
    quizService.clearSession();
    setHasStoredSession(false);
    setRestoreOff(true);
    setViewStored(false);
    setSessionToken(null);
    setSessionSponsor(null);
    setCurrentQuestion(null);
    setCurrentStep(1);
    setAnswers({});
    setQuestionHistory([]);
    setStage('welcome');
  }, []);

  // ── Análisis y resultados ────────────────────────────────────────────────
  // Terminadas las preguntas, el análisis corre aparte en el API: se pregunta el estado hasta
  // que termina y entonces se piden los resultados. Si el estado falla, se piden de una vez
  // (el API los resuelve por su cuenta).
  const done = stage === 'done' || restored;
  const analysis = useQuizAnalysis(activeToken, done);
  const analysisSettled = analysis.isError || (analysis.isSuccess && !isAnalyzing(analysis.data));
  const results = useHealthResults(activeToken, done && analysisSettled);
  const resultsReady = results.isSuccess && !isAnalyzing(results.data);

  const answering = submitAnswer.isPending || submitMultipleAnswer.isPending;
  // Enviando la ÚLTIMA respuesta: ya se muestra «Analizando» en vez de la pregunta congelada.
  const sendingLast = answering && currentStep >= totalSteps;

  return (
    <>
      <Header />
      <main className="min-h-[100dvh] bg-gradient-to-b from-gray-50 to-white pb-20 pt-40 sm:pt-44">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:max-w-6xl lg:px-8">
          {!healthEnabled || restoreDeciding ? (
            // Interruptor cargando (o apagado y en camino a /quiz), o viendo si hay resultados que reabrir.
            <div className="mx-auto max-w-2xl space-y-4" aria-busy="true" aria-label={t('loading')}>
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-12 w-full max-w-lg" />
              <Skeleton className="h-6 w-full max-w-md" />
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-11 w-56" />
            </div>
          ) : (
            <>
              {!restored && (stage === 'welcome' || stage === 'starting') && (
                <HealthWelcome
                  sponsor={sponsor}
                  onStart={handleStart}
                  onResume={handleResume}
                  onViewResults={() => setViewStored(true)}
                  storedEvaluation={storedEvaluation}
                  isLoading={stage === 'starting'}
                />
              )}

              {stage === 'questions' &&
                currentQuestion &&
                (sendingLast ? (
                  <QuizAnalyzing />
                ) : (
                  <>
                    <QuizProgress current={currentStep} total={totalSteps} />
                    <QuizQuestion
                      question={currentQuestion}
                      onAnswer={handleAnswer}
                      onMultipleAnswer={handleMultipleAnswer}
                      onPrevious={handlePrevious}
                      canGoPrevious={questionHistory.length > 0}
                      selectedAnswer={answers[currentQuestion.questionKey]}
                      isLoading={answering}
                    />
                  </>
                ))}

              {done &&
                (resultsReady && results.data ? (
                  <HealthResults result={results.data} onRestart={handleRestart} onSaveEmail={handleSaveEmail} />
                ) : results.isError ? (
                  <div className="mx-auto max-w-md py-12 text-center">
                    <p className="text-gray-700">{t('resultsError')}</p>
                    <div className="mt-4 flex justify-center gap-3">
                      <Button onClick={() => void results.refetch()}>{t('retry')}</Button>
                    </div>
                  </div>
                ) : (
                  <QuizAnalyzing />
                ))}
            </>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
