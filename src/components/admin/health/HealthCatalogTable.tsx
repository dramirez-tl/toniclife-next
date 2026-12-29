'use client';

// HealthCatalogTable — Productos del catálogo de salud con los datos del país elegido:
// precio público, diferencia contra el precio de distribuidor, existencias y si HOY la
// evaluación puede recomendarlo (y, si no, por qué).

import { PencilSquareIcon, TrashIcon } from '@heroicons/react/24/outline';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCurrency } from '@/lib/currency';
import {
  CATALOG_STATE_TEXT,
  CATALOG_WARNING_TEXT,
  catalogRowState,
  catalogRowWarnings,
  type CatalogRowState,
} from '@/lib/health/catalog-admin';
import type { HealthCatalogRow } from '@/types/health-catalog';

const STATE_BADGE: Record<CatalogRowState, 'success' | 'secondary' | 'warning'> = {
  eligible: 'success',
  off: 'secondary',
  no_price: 'warning',
  not_sellable: 'warning',
  no_stock: 'warning',
};

const numberFormat = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });

interface Props {
  rows: HealthCatalogRow[];
  /** Objetivo `pregunta:respuesta` → texto legible. */
  tagLabels: Map<string, string>;
  onEdit: (row: HealthCatalogRow) => void;
  onRemove: (row: HealthCatalogRow) => void;
}

export function HealthCatalogTable({ rows, tagLabels, onEdit, onRemove }: Props) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Clave</TableHead>
          <TableHead>Producto</TableHead>
          <TableHead>Grupo y sabor</TableHead>
          <TableHead>Objetivos</TableHead>
          <TableHead className="text-right">Precio público</TableHead>
          <TableHead className="text-right">Diferencia</TableHead>
          <TableHead className="text-right">Existencias</TableHead>
          <TableHead>Hoy</TableHead>
          <TableHead className="text-right">
            <span className="sr-only">Acciones</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const state = catalogRowState(row);
          const warnings = catalogRowWarnings(row);
          const tags = row.goalTags.map((tag) => tagLabels.get(tag) ?? tag);
          return (
            <TableRow key={row.productId}>
              <TableCell className="font-medium tabular-nums">{row.code}</TableCell>
              <TableCell className="max-w-64 whitespace-normal">
                <p className="font-medium">{row.name}</p>
                {row.categoryName && <p className="text-xs text-muted-foreground">{row.categoryName}</p>}
              </TableCell>
              <TableCell className="max-w-52 whitespace-normal">
                <p>{row.groupName || row.groupKey}</p>
                <p className="text-xs text-muted-foreground">
                  {row.groupKey}
                  {row.variantLabel ? ` · ${row.variantLabel}` : ''}
                </p>
              </TableCell>
              <TableCell className="max-w-56 whitespace-normal">
                {tags.length === 0 ? (
                  <span className="text-muted-foreground">Ninguno</span>
                ) : (
                  <span title={tags.join('\n')}>
                    {tags.slice(0, 2).join(' · ')}
                    {tags.length > 2 && <span className="text-muted-foreground"> y {tags.length - 2} más</span>}
                  </span>
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {row.publicPrice ? formatCurrency(row.publicPrice, row.currencyCode ?? 'MXN') : '—'}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {row.marginPct === null ? '—' : `${row.marginPct.toFixed(1)} %`}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {row.stock === null ? 'No aplica' : numberFormat.format(row.stock)}
              </TableCell>
              <TableCell className="max-w-56 whitespace-normal">
                <Badge variant={STATE_BADGE[state]} title={CATALOG_STATE_TEXT[state].detail}>
                  {CATALOG_STATE_TEXT[state].label}
                </Badge>
                {warnings.map((warning) => (
                  <p key={warning} className="mt-1 text-xs text-amber-700">
                    {CATALOG_WARNING_TEXT[warning]}
                  </p>
                ))}
              </TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="icon-sm" onClick={() => onEdit(row)} aria-label={`Editar ${row.code}`}>
                    <PencilSquareIcon className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onRemove(row)}
                    aria-label={`Quitar ${row.code} del catálogo`}
                    className="text-destructive hover:text-destructive"
                  >
                    <TrashIcon className="h-4 w-4" />
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
