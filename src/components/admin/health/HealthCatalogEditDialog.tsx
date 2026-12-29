'use client';

// HealthCatalogEditDialog — Alta o cambio de UN producto del catálogo de salud.
//
// Lo que se captura: si se recomienda, su grupo de sabores (la evaluación nunca recomienda
// dos productos del mismo grupo), el sabor, los objetivos con los que encaja
// (pregunta:respuesta) y una nota corta para la IA. El API reemplaza el renglón completo,
// por eso el formulario siempre manda todos los campos.

import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useSaveHealthCatalogItem } from '@/hooks/useHealthCatalog';
import { apiErrorMessage } from '@/lib/api-error';
import type { HealthCatalogInput, HealthQuestion } from '@/types/health-catalog';

export interface HealthCatalogEditTarget {
  productId: string;
  code: string;
  name: string;
  /** true = todavía no está en el catálogo (alta). */
  isNew: boolean;
  values: Required<HealthCatalogInput>;
}

/** Valores con los que arranca un producto que se agrega. */
export const NEW_CATALOG_VALUES: Required<HealthCatalogInput> = {
  recommend: true,
  publicSale: false,
  groupKey: '',
  groupName: '',
  variantLabel: '',
  goalTags: [],
  aiNotes: '',
  sortOrder: 100,
};

interface Props {
  target: HealthCatalogEditTarget | null;
  onClose: () => void;
  questions: HealthQuestion[];
  /** Grupos que ya existen en el catálogo, para elegir en vez de teclear. */
  groups: { key: string; name: string | null }[];
}

export function HealthCatalogEditDialog({ target, onClose, questions, groups }: Props) {
  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        {/* El formulario se monta por producto: su estado nace de `target.values`. */}
        {target && (
          <EditForm key={target.productId} target={target} onClose={onClose} questions={questions} groups={groups} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditForm({ target, onClose, questions, groups }: Props & { target: HealthCatalogEditTarget }) {
  const ids = useId();
  const save = useSaveHealthCatalogItem();
  const [values, setValues] = useState<Required<HealthCatalogInput>>(target.values);
  const set = <K extends keyof HealthCatalogInput>(key: K, value: Required<HealthCatalogInput>[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const toggleTag = (tag: string, checked: boolean) =>
    set('goalTags', checked ? [...values.goalTags.filter((t) => t !== tag), tag] : values.goalTags.filter((t) => t !== tag));

  // Al elegir un grupo que ya existe se trae su nombre visible (si aún no se escribió otro).
  const handleGroupKey = (groupKey: string) => {
    const known = groups.find((g) => g.key === groupKey.trim().toLowerCase());
    setValues((prev) => ({
      ...prev,
      groupKey,
      groupName: known?.name && !prev.groupName ? known.name : prev.groupName,
    }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await save.mutateAsync({
        productId: target.productId,
        input: {
          ...values,
          groupKey: values.groupKey.trim(),
          groupName: values.groupName.trim(),
          variantLabel: values.variantLabel.trim(),
          aiNotes: values.aiNotes.trim(),
        },
      });
      toast.success(target.isNew ? 'Producto agregado al catálogo de salud' : 'Producto actualizado');
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se pudo guardar el producto'));
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <DialogHeader>
        <DialogTitle>{target.isNew ? 'Agregar al catálogo de salud' : 'Editar producto del catálogo'}</DialogTitle>
        <DialogDescription>
          <span className="font-medium text-foreground">{target.code}</span> · {target.name}
        </DialogDescription>
      </DialogHeader>

      <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-3">
        <div>
          <Label htmlFor={`${ids}-recommend`}>La evaluación puede recomendarlo</Label>
          <p className="text-sm text-muted-foreground">
            Apagado se queda en el catálogo, pero no se le ofrece a nadie.
          </p>
        </div>
        <Switch
          id={`${ids}-recommend`}
          checked={values.recommend}
          onCheckedChange={(checked) => set('recommend', checked)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${ids}-group`}>Grupo de sabores</Label>
          <Input
            id={`${ids}-group`}
            list={`${ids}-groups`}
            value={values.groupKey}
            maxLength={80}
            placeholder="shake-24"
            onChange={(e) => handleGroupKey(e.target.value)}
          />
          <datalist id={`${ids}-groups`}>
            {groups.map((g) => (
              <option key={g.key} value={g.key}>
                {g.name ?? g.key}
              </option>
            ))}
          </datalist>
          <p className="text-xs text-muted-foreground">
            Los sabores de un mismo producto llevan el mismo grupo: solo se recomienda uno y la persona elige el
            sabor. Vacío = el producto va solo.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${ids}-group-name`}>Nombre del grupo</Label>
          <Input
            id={`${ids}-group-name`}
            value={values.groupName}
            maxLength={120}
            placeholder="24 Shake"
            onChange={(e) => set('groupName', e.target.value)}
          />
          <p className="text-xs text-muted-foreground">Como lo verá la persona en su resultado.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${ids}-variant`}>Sabor o presentación</Label>
          <Input
            id={`${ids}-variant`}
            value={values.variantLabel}
            maxLength={80}
            placeholder="Vainilla"
            onChange={(e) => set('variantLabel', e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${ids}-order`}>Orden</Label>
          <Input
            id={`${ids}-order`}
            type="number"
            min={0}
            max={100000}
            step={1}
            value={values.sortOrder}
            onChange={(e) => set('sortOrder', Math.max(0, Math.min(100000, Math.round(Number(e.target.value) || 0))))}
          />
          <p className="text-xs text-muted-foreground">Menor = primero cuando hay empate.</p>
        </div>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Objetivos con los que encaja</legend>
        <p className="text-sm text-muted-foreground">
          Marca las respuestas de la evaluación para las que este producto es buena opción. Con esto se elige
          cuando la IA no contesta, y a la IA le sirve de guía.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          {questions.map((q) => (
            <div key={q.key} className="rounded-lg border border-border p-3">
              <p className="text-sm font-medium">
                {q.number}. {q.text.es}
              </p>
              <div className="mt-2 space-y-1.5">
                {q.options.map((o) => {
                  const tag = `${q.key}:${o.value}`.toLowerCase();
                  const id = `${ids}-tag-${tag}`;
                  return (
                    <div key={tag} className="flex items-center gap-2">
                      <Checkbox
                        id={id}
                        checked={values.goalTags.includes(tag)}
                        onCheckedChange={(checked) => toggleTag(tag, checked === true)}
                      />
                      <Label htmlFor={id} className="font-normal">
                        {o.label.es}
                      </Label>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <Label htmlFor={`${ids}-notes`}>Nota para la IA (opcional)</Label>
        <Textarea
          id={`${ids}-notes`}
          value={values.aiNotes}
          maxLength={500}
          rows={3}
          placeholder="Ej.: no recomendar a quien busca subir masa muscular."
          onChange={(e) => set('aiNotes', e.target.value)}
        />
        <p className="text-xs text-muted-foreground">{values.aiNotes.length} de 500. La persona no ve esta nota.</p>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
          Cancelar
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          {target.isNew ? 'Agregar' : 'Guardar cambios'}
        </Button>
      </DialogFooter>
    </form>
  );
}
