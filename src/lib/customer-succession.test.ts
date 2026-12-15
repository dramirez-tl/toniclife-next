// Reglas puras de la pantalla «Sucesión de titular». Datos inventados.

import { describe, expect, it } from 'vitest';
import {
  accessOutcomeText,
  ageOn,
  buildSuccessionFormData,
  businessTodayIso,
  canManageSuccession,
  checkSuccessionForm,
  emptySuccessionForm,
  problemsByField,
  sameCustomerNumber,
  successionProblemsOf,
} from './customer-succession';
import type { SuccessionFormValues } from '@/types/customer-succession';

const TODAY = '2026-12-14';

function filled(over: Partial<SuccessionFormValues> = {}): SuccessionFormValues {
  return {
    ...emptySuccessionForm(),
    eventDate: '2026-10-30',
    relationship: 'Hija',
    reason: 'Solicitud de Atención a Líderes con el expediente completo.',
    confirmNumber: '900123',
    firstName: 'Rosa Elena',
    lastName: 'Prueba',
    dateOfBirth: '1990-02-15',
    ...over,
  };
}

const check = (values: SuccessionFormValues, hasFile = true) =>
  checkSuccessionForm(values, { customerNumber: '900123', hasFile, today: TODAY }).map((p) => p.field);

describe('canManageSuccession', () => {
  it('la ve el superadministrador y quien tiene el permiso propio', () => {
    expect(canManageSuccession(['super_admin'], [])).toBe(true);
    expect(canManageSuccession(['administrador'], ['customers:succession'])).toBe(true);
    expect(canManageSuccession(['administrador'], ['customers:*'])).toBe(true);
  });

  it('no basta con poder editar distribuidores', () => {
    expect(canManageSuccession(['operaciones'], ['customers:read', 'customers:update'])).toBe(false);
    expect(canManageSuccession([], [])).toBe(false);
  });
});

describe('businessTodayIso / ageOn', () => {
  it('el día es el de hora Centro, no el de UTC', () => {
    // 15-dic 02:00 UTC = 14-dic 20:00 hora Centro.
    expect(businessTodayIso(new Date('2026-12-15T02:00:00Z'))).toBe('2026-12-14');
    expect(businessTodayIso(new Date('2026-12-15T06:30:00Z'))).toBe('2026-12-15');
  });

  it('cuenta los años cumplidos', () => {
    expect(ageOn('2008-12-14', TODAY)).toBe(18);
    expect(ageOn('2008-12-15', TODAY)).toBe(17);
    expect(ageOn('1990-02-15', TODAY)).toBe(36);
  });
});

describe('sameCustomerNumber', () => {
  it('ignora espacios, «#» y ceros a la izquierda', () => {
    expect(sameCustomerNumber(' #0900123 ', '900123')).toBe(true);
    expect(sameCustomerNumber('900123', '0900123')).toBe(true);
  });

  it('vacío u otro número no confirman', () => {
    expect(sameCustomerNumber('', '900123')).toBe(false);
    expect(sameCustomerNumber('900124', '900123')).toBe(false);
    expect(sameCustomerNumber('900123', null)).toBe(false);
  });
});

describe('checkSuccessionForm', () => {
  it('una captura completa no tiene problemas', () => {
    expect(check(filled())).toEqual([]);
  });

  it('la captura vacía señala todo lo obligatorio, en el orden de la pantalla', () => {
    expect(check(emptySuccessionForm(), false)).toEqual([
      'eventDate',
      'relationship',
      'reason',
      'file',
      'firstName',
      'lastName',
      'dateOfBirth',
      'confirmNumber',
    ]);
  });

  it('en defunción la fecha es obligatoria y no puede ser futura; con otro motivo es opcional', () => {
    expect(check(filled({ eventDate: '' }))).toEqual(['eventDate']);
    expect(check(filled({ eventDate: '2026-12-15' }))).toEqual(['eventDate']);
    expect(check(filled({ reasonCode: 'other', eventDate: '' }))).toEqual([]);
    expect(check(filled({ reasonCode: 'other', eventDate: '2027-01-01' }))).toEqual(['eventDate']);
  });

  it('quien recibe debe ser mayor de edad', () => {
    expect(check(filled({ dateOfBirth: '2008-12-15' }))).toEqual(['dateOfBirth']);
    expect(check(filled({ dateOfBirth: '2008-12-14' }))).toEqual([]);
    expect(check(filled({ dateOfBirth: '2027-01-01' }))).toEqual(['dateOfBirth']);
  });

  it('CURP y correo son opcionales, pero si vienen deben verse bien', () => {
    expect(check(filled({ curp: 'PELR900215' }))).toEqual(['curp']);
    expect(check(filled({ curp: 'PELR900215MDFRPS09' }))).toEqual([]);
    expect(check(filled({ email: 'rosa.prueba' }))).toEqual(['email']);
    expect(check(filled({ email: 'rosa.prueba@ejemplo.test' }))).toEqual([]);
  });

  it('el motivo tiene mínimo y máximo', () => {
    expect(check(filled({ reason: 'corto' }))).toEqual(['reason']);
    expect(check(filled({ reason: 'x'.repeat(501) }))).toEqual(['reason']);
  });

  it('hay que teclear el número de ESTA ficha', () => {
    expect(check(filled({ confirmNumber: '900124' }))).toEqual(['confirmNumber']);
  });
});

describe('buildSuccessionFormData', () => {
  const file = new File(['%PDF-1.7'], 'expediente.pdf', { type: 'application/pdf' });

  it('manda lo capturado, sin opcionales vacíos, con la CURP en mayúsculas', () => {
    const form = buildSuccessionFormData(
      filled({
        curp: ' pelr900215mdfrps09 ',
        email: ' rosa.prueba@ejemplo.test ',
        firstName: ' Rosa Elena ',
        confirmNumber: ' #900 123 ',
      }),
      file,
    );
    expect(form.get('firstName')).toBe('Rosa Elena');
    expect(form.get('curp')).toBe('PELR900215MDFRPS09');
    expect(form.get('email')).toBe('rosa.prueba@ejemplo.test');
    expect(form.get('reasonCode')).toBe('death');
    expect(form.get('confirmNumber')).toBe('900123');
    expect(form.get('removeAddresses')).toBe('true');
    expect(form.get('sendAccessInvite')).toBe('true');
    expect(form.has('mothersLastName')).toBe(false);
    expect(form.has('phone')).toBe(false);
    expect(form.has('maritalStatus')).toBe(false);
    expect((form.get('file') as File).name).toBe('expediente.pdf');
  });

  it('sin correo no se pide la invitación, aunque la casilla esté marcada', () => {
    const form = buildSuccessionFormData(filled({ sendAccessInvite: true, removeAddresses: false }), file);
    expect(form.get('sendAccessInvite')).toBe('false');
    expect(form.get('removeAddresses')).toBe('false');
  });
});

describe('lo que contesta el servidor', () => {
  it('lee los campos por corregir de un 400 SUCCESSION_INVALID', () => {
    const err = {
      response: {
        status: 400,
        data: {
          code: 'SUCCESSION_INVALID',
          problems: [
            { field: 'curp', message: 'La CURP no es válida.' },
            { field: 'curp', message: 'Otro aviso de la CURP.' },
            { field: 'phone', message: 'El teléfono debe tener 10 dígitos.' },
            { field: 'x', message: '' },
            null,
          ],
        },
      },
    };
    const problems = successionProblemsOf(err);
    expect(problems).toHaveLength(3);
    expect(problemsByField(problems)).toEqual({
      curp: 'La CURP no es válida.',
      phone: 'El teléfono debe tener 10 dígitos.',
    });
  });

  it('sin lista de problemas devuelve vacío', () => {
    expect(successionProblemsOf(new Error('sin red'))).toEqual([]);
    expect(successionProblemsOf({ response: { data: { message: 'No' } } })).toEqual([]);
    expect(successionProblemsOf(null)).toEqual([]);
  });

  it('explica qué pasó con el acceso de quien recibe', () => {
    expect(accessOutcomeText('invite_sent').ok).toBe(true);
    for (const outcome of ['invite_failed', 'no_email', 'not_requested'] as const) {
      const { ok, text } = accessOutcomeText(outcome);
      expect(ok).toBe(false);
      expect(text).toContain('Usuarios › Distribuidores');
    }
  });
});
