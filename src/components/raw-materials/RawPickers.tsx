'use client';

// Buscadores de Materia Prima que consultan al API mientras se escribe: insumo,
// proveedor y producto que se fabrica. El catálogo de insumos pasa de mil
// claves, por eso no se carga completo en un selector.

import { useState, type ReactNode } from 'react';
import { Check, ChevronsUpDown, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import {
  useFinishedProductLookup,
  useRawMaterialLookup,
  useRawSuppliers,
} from '@/hooks/useRawMaterials';
import type { FinishedProductLookup, RawMaterialLookup, RawSupplier } from '@/types/raw-materials';

interface PickerShellProps<T> {
  id?: string;
  value: T | null;
  onChange: (value: T | null) => void;
  options: T[];
  isLoading: boolean;
  search: string;
  onSearchChange: (search: string) => void;
  getKey: (option: T) => string;
  /** Texto del botón cuando hay algo elegido. */
  getLabel: (option: T) => string;
  renderOption: (option: T) => ReactNode;
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  disabled?: boolean;
  invalid?: boolean;
  /** Muestra «Quitar» para dejar el campo vacío. */
  clearable?: boolean;
  className?: string;
}

function PickerShell<T>({
  id,
  value,
  onChange,
  options,
  isLoading,
  search,
  onSearchChange,
  getKey,
  getLabel,
  renderOption,
  placeholder,
  searchPlaceholder,
  emptyText,
  disabled,
  invalid,
  clearable,
  className,
}: PickerShellProps<T>) {
  const [open, setOpen] = useState(false);
  const selectedKey = value ? getKey(value) : null;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onSearchChange('');
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          className={cn('w-full justify-between font-normal', !value && 'text-muted-foreground', className)}
        >
          <span className="flex-1 truncate text-left" title={value ? getLabel(value) : undefined}>
            {value ? getLabel(value) : placeholder}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(92vw,460px)] p-0">
        {/* shouldFilter=false: el filtro lo hace el API con lo que se escribe. */}
        <Command shouldFilter={false}>
          <CommandInput value={search} onValueChange={onSearchChange} placeholder={searchPlaceholder} />
          <CommandList className="overscroll-contain">
            {isLoading && options.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Buscando…
              </div>
            ) : (
              <CommandEmpty>{emptyText}</CommandEmpty>
            )}
            {clearable && value && (
              <CommandGroup>
                <CommandItem
                  value="__quitar__"
                  onSelect={() => {
                    onChange(null);
                    setOpen(false);
                  }}
                >
                  <span className="text-muted-foreground">Quitar selección</span>
                </CommandItem>
              </CommandGroup>
            )}
            {options.length > 0 && (
              <CommandGroup>
                {options.map((option) => {
                  const key = getKey(option);
                  return (
                    <CommandItem
                      key={key}
                      value={key}
                      onSelect={() => {
                        onChange(option);
                        setOpen(false);
                      }}
                    >
                      <Check className={cn('h-4 w-4 shrink-0', key === selectedKey ? 'opacity-100' : 'opacity-0')} />
                      <span className="min-w-0 flex-1">{renderOption(option)}</span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

interface PickerProps<T> {
  id?: string;
  value: T | null;
  onChange: (value: T | null) => void;
  disabled?: boolean;
  invalid?: boolean;
  clearable?: boolean;
  placeholder?: string;
  className?: string;
}

/** Insumo activo del catálogo (busca por clave o nombre). */
export function RawItemPicker({
  placeholder = 'Buscar insumo por clave o nombre',
  ...props
}: PickerProps<RawMaterialLookup>) {
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 250);
  const { data, isFetching } = useRawMaterialLookup(debounced);

  return (
    <PickerShell<RawMaterialLookup>
      {...props}
      options={data ?? []}
      isLoading={isFetching}
      search={search}
      onSearchChange={setSearch}
      getKey={(o) => o.id}
      getLabel={(o) => `${o.code} · ${o.name}`}
      renderOption={(o) => (
        <span className="flex flex-col">
          <span className="font-mono text-sm font-semibold">{o.code}</span>
          <span className="break-words text-xs text-muted-foreground">
            {o.name} · se lleva en {o.unit}
            {!o.unitConfirmed && ' (unidad por confirmar)'}
          </span>
        </span>
      )}
      placeholder={placeholder}
      searchPlaceholder="Clave o nombre…"
      emptyText="No hay un insumo activo con esa clave o nombre."
    />
  );
}

/** Proveedor activo. */
export function RawSupplierPicker({
  placeholder = 'Buscar proveedor',
  ...props
}: PickerProps<RawSupplier>) {
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 250);
  const { data, isFetching } = useRawSuppliers({
    search: debounced.trim() || undefined,
    status: 'active',
    limit: 30,
  });

  return (
    <PickerShell<RawSupplier>
      {...props}
      options={data?.items ?? []}
      isLoading={isFetching}
      search={search}
      onSearchChange={setSearch}
      getKey={(o) => o.id}
      getLabel={(o) => o.name}
      renderOption={(o) => (
        <span className="flex flex-col">
          <span className="break-words text-sm">{o.name}</span>
          <span className="text-xs text-muted-foreground">
            {o.code}
            {o.tradeName ? ` · ${o.tradeName}` : ''}
          </span>
        </span>
      )}
      placeholder={placeholder}
      searchPlaceholder="Nombre, razón social o código…"
      emptyText="No hay un proveedor activo con ese nombre. Se da de alta en Proveedores."
    />
  );
}

/** Producto que se fabrica (catálogo de producto terminado). */
export function FinishedProductPicker({
  placeholder = 'Buscar producto por clave o nombre',
  ...props
}: PickerProps<FinishedProductLookup>) {
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 250);
  const { data, isFetching } = useFinishedProductLookup(debounced);
  const tooShort = debounced.trim().length < 2;

  return (
    <PickerShell<FinishedProductLookup>
      {...props}
      options={tooShort ? [] : (data ?? [])}
      isLoading={!tooShort && isFetching}
      search={search}
      onSearchChange={setSearch}
      getKey={(o) => o.id}
      getLabel={(o) => `${o.code} · ${o.name}`}
      renderOption={(o) => (
        <span className="flex flex-col">
          <span className="font-mono text-sm font-semibold">{o.code}</span>
          <span className="break-words text-xs text-muted-foreground">{o.name}</span>
        </span>
      )}
      placeholder={placeholder}
      searchPlaceholder="Escribe 2 letras o más…"
      emptyText={tooShort ? 'Escribe la clave o parte del nombre.' : 'No hay un producto con esa clave o nombre.'}
    />
  );
}
