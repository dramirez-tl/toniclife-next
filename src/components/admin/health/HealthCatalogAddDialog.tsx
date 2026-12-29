'use client';

// HealthCatalogAddDialog — Buscar un producto (por clave o nombre) para agregarlo al catálogo
// de salud. El API solo devuelve productos que todavía no están en el catálogo.

import { useId, useState } from 'react';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useHealthProductSearch } from '@/hooks/useHealthCatalog';
import { apiErrorMessage } from '@/lib/api-error';
import type { HealthProductOption } from '@/types/health-catalog';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (product: HealthProductOption) => void;
}

export function HealthCatalogAddDialog({ open, onOpenChange, onPick }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Agregar producto</DialogTitle>
          <DialogDescription>
            Busca por clave o por nombre. Solo salen productos que aún no están en el catálogo de salud.
          </DialogDescription>
        </DialogHeader>
        {/* Radix desmonta el contenido al cerrar: la búsqueda empieza limpia cada vez. */}
        <SearchBody onPick={onPick} />
      </DialogContent>
    </Dialog>
  );
}

function SearchBody({ onPick }: { onPick: (product: HealthProductOption) => void }) {
  const id = useId();
  const [text, setText] = useState('');
  // Se consulta al dejar de teclear, no en cada letra.
  const term = useDebouncedValue(text.trim(), 300);
  const search = useHealthProductSearch(term);
  const tooShort = term.length < 2;

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor={id}>Producto</Label>
        <div className="relative">
          <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id={id}
            autoFocus
            value={text}
            placeholder="Clave o nombre"
            className="pl-9"
            onChange={(e) => setText(e.target.value)}
          />
        </div>
      </div>

      <div className="max-h-80 overflow-y-auto rounded-lg border border-border" aria-live="polite">
        {tooShort ? (
          <p className="p-4 text-sm text-muted-foreground">Escribe al menos 2 letras o números.</p>
        ) : search.isPending ? (
          <div className="space-y-2 p-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : search.isError ? (
          <p className="p-4 text-sm text-destructive">
            {apiErrorMessage(search.error, 'No se pudo buscar el producto')}
          </p>
        ) : search.data.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">
            Sin resultados. Puede que el producto ya esté en el catálogo o que la clave sea otra.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {search.data.map((product) => (
              <li key={product.productId}>
                <button
                  type="button"
                  onClick={() => onPick(product)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{product.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {product.code}
                      {product.categoryName ? ` · ${product.categoryName}` : ''}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-medium text-primary">Agregar</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
