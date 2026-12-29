'use client';

// HealthCatalogImportDialog — Carga por lista del catálogo de salud (la hoja de Marketing).
//
// La lista entra como archivo CSV o pegada tal cual desde Excel. Antes de mandar nada se
// revisa en pantalla (renglones listos, omitidos y errores con su número de renglón). El API
// la guarda toda o nada: con un solo error no se guarda ningún renglón.

import { useId, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { ArrowDownTrayIcon, ArrowUpTrayIcon } from '@heroicons/react/24/outline';
import { buildCsv, downloadCsv } from '@/components/admin/products/lib/csv';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useBulkHealthCatalog } from '@/hooks/useHealthCatalog';
import { apiErrorMessage } from '@/lib/api-error';
import {
  allowedGoalTags,
  catalogSheetHeaders,
  issuesFromApi,
  parseCatalogSheet,
  SHEET_MAX_ROWS,
  type SheetIssue,
} from '@/lib/health/catalog-sheet';
import type { HealthQuestion } from '@/types/health-catalog';

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_ISSUES_SHOWN = 50;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  questions: HealthQuestion[];
}

export function HealthCatalogImportDialog({ open, onOpenChange, questions }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Cargar el catálogo por lista</DialogTitle>
          <DialogDescription>
            Sube el archivo CSV o pega los renglones directo desde Excel, con el renglón de encabezados. Los
            productos que ya están en el catálogo se actualizan con lo que traiga la lista.
          </DialogDescription>
        </DialogHeader>
        {/* Radix desmonta el contenido al cerrar: cada carga empieza limpia. */}
        <ImportBody questions={questions} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function IssueList({ title, issues }: { title: string; issues: SheetIssue[] }) {
  const shown = issues.slice(0, MAX_ISSUES_SHOWN);
  return (
    <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3" role="alert">
      <p className="text-sm font-medium text-destructive">{title}</p>
      <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto text-sm">
        {shown.map((issue, i) => (
          <li key={`${issue.line}-${issue.code}-${i}`}>
            {issue.line > 0 && <span className="font-medium">Renglón {issue.line}</span>}
            {issue.line > 0 && issue.code ? ` (${issue.code})` : ''}
            {issue.line > 0 ? ': ' : ''}
            {issue.message}
          </li>
        ))}
      </ul>
      {issues.length > shown.length && (
        <p className="mt-2 text-xs text-muted-foreground">
          Y {issues.length - shown.length} más. Corrige estos y vuelve a revisar.
        </p>
      )}
    </div>
  );
}

function ImportBody({ questions, onDone }: { questions: HealthQuestion[]; onDone: () => void }) {
  const id = useId();
  const bulk = useBulkHealthCatalog();
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [apiIssues, setApiIssues] = useState<SheetIssue[]>([]);

  const allowedTags = useMemo(() => allowedGoalTags(questions), [questions]);
  const parsed = useMemo(
    () => (text.trim() ? parseCatalogSheet(text, { allowedTags }) : null),
    [text, allowedTags],
  );
  const ready = !!parsed && parsed.errors.length === 0 && parsed.rows.length > 0;

  const changeText = (value: string, name: string | null) => {
    setText(value);
    setFileName(name);
    setApiIssues([]);
  };

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      toast.error('El archivo pesa más de 2 MB. Guarda solo la hoja del catálogo como CSV.');
      return;
    }
    if (/\.(xlsx|xls)$/i.test(file.name)) {
      toast.error('Ese archivo es de Excel. Guárdalo como CSV, o copia los renglones y pégalos aquí.');
      return;
    }
    try {
      changeText(await file.text(), file.name);
    } catch {
      toast.error('No se pudo leer el archivo');
    }
  };

  const handleTemplate = () => {
    downloadCsv(buildCsv(catalogSheetHeaders(), []), 'catalogo-salud-plantilla.csv');
  };

  const handleSubmit = async () => {
    if (!parsed || !ready) return;
    setApiIssues([]);
    try {
      const result = await bulk.mutateAsync(parsed.rows);
      if (result.errors.length > 0) {
        setApiIssues(issuesFromApi(result.errors, parsed.lines));
        toast.error('La lista trae errores: no se guardó ningún renglón');
        return;
      }
      toast.success(
        result.saved === 1 ? '1 producto cargado al catálogo de salud' : `${result.saved} productos cargados al catálogo de salud`,
      );
      onDone();
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se pudo cargar la lista'));
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
        <p className="font-medium">Columnas</p>
        <p className="mt-1 text-muted-foreground">
          {catalogSheetHeaders().join(' · ')}. Solo «Clave» es obligatoria. «Recomendar» va con sí o no: un
          renglón sin marcar no se toca. «Objetivos» van como pregunta:respuesta separados por coma (por ejemplo
          goals:energy, energy_level:low). Máximo {SHEET_MAX_ROWS} renglones por carga.
        </p>
        <Button type="button" variant="link" className="mt-1 h-auto p-0" onClick={handleTemplate}>
          <ArrowDownTrayIcon className="h-4 w-4" />
          Descargar plantilla
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" asChild>
          <label htmlFor={`${id}-file`} className="cursor-pointer">
            <ArrowUpTrayIcon className="h-4 w-4" />
            Elegir archivo CSV
          </label>
        </Button>
        <input id={`${id}-file`} type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" className="sr-only" onChange={handleFile} />
        {fileName && <span className="text-sm text-muted-foreground">{fileName}</span>}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${id}-paste`}>O pega aquí los renglones desde Excel</Label>
        <Textarea
          id={`${id}-paste`}
          value={text}
          rows={7}
          spellCheck={false}
          placeholder={'Clave\tRecomendar\tGrupo\tNombre del grupo\tSabor\tObjetivos'}
          className="font-mono text-xs"
          onChange={(e) => changeText(e.target.value, null)}
        />
      </div>

      {parsed && (
        <div className="space-y-3" aria-live="polite">
          {parsed.errors.length === 0 ? (
            <p className="text-sm">
              <span className="font-medium">
                {parsed.rows.length === 1 ? '1 producto listo' : `${parsed.rows.length} productos listos`}
              </span>{' '}
              para cargar
              {parsed.skipped > 0 &&
                `; ${parsed.skipped} ${parsed.skipped === 1 ? 'renglón sin marcar se omite' : 'renglones sin marcar se omiten'}`}
              .
            </p>
          ) : (
            <IssueList title="Corrige esto antes de cargar (no se ha guardado nada)" issues={parsed.errors} />
          )}
          {parsed.unknownHeaders.length > 0 && (
            <p className="text-sm text-muted-foreground">
              Columnas que no se usan: {parsed.unknownHeaders.join(', ')}.
            </p>
          )}
        </div>
      )}

      {apiIssues.length > 0 && (
        <IssueList title="El sistema encontró errores: no se guardó ningún renglón" issues={apiIssues} />
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={bulk.isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={handleSubmit} disabled={!ready || bulk.isPending}>
          {bulk.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          {ready && parsed ? `Cargar ${parsed.rows.length} ${parsed.rows.length === 1 ? 'producto' : 'productos'}` : 'Cargar'}
        </Button>
      </DialogFooter>
    </div>
  );
}
