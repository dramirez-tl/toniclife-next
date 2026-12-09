// Alta de distribuidor desde el admin: qué se valida y qué se manda.
// Los RFC y CURP de estas pruebas son inventados: no son de nadie.
import { describe, expect, it } from 'vitest';
import {
  EMPTY_REGISTRATION,
  birthDateFromCurp,
  buildCreatePayload,
  cleanOfficialId,
  registrationProblems,
  rfcInUseMessage,
  rfcLooksForeign,
  rfcMatchesCurp,
  rfcToCheck,
  type RegistrationForm,
} from './customer-registration';

const RFC = 'GOLA850101AB1';
const CURP = 'GOLA850101HDFNRN09';
const RFC_LIDER = 'PERL700315QX2';
const BRANCH = '11111111-1111-4111-8111-111111111901';
const SPONSOR = '22222222-2222-4222-8222-222222222222';
const PRICE = '33333333-3333-4333-8333-333333333333';

const form = (over: Partial<RegistrationForm> = {}): RegistrationForm => ({
  ...EMPTY_REGISTRATION,
  firstName: 'Ana',
  lastName: 'Gómez',
  email: 'ana@example.com',
  branchId: BRANCH,
  sponsorId: SPONSOR,
  ...over,
});

describe('identificadores oficiales', () => {
  it('se guardan en mayúsculas y sin separadores (antes solo SE VEÍAN en mayúsculas)', () => {
    expect(cleanOfficialId(' gola-850101 ab1 ')).toBe(RFC);
    expect(cleanOfficialId('gola850101hdfnrn09')).toBe(CURP);
  });

  it('la CURP dice la fecha de nacimiento, con su siglo', () => {
    expect(birthDateFromCurp(CURP)).toBe('1985-01-01');
    // Penúltimo carácter con letra: nacido de 2000 en adelante.
    expect(birthDateFromCurp('MARA030412MPLRXNA0')).toBe('2003-04-12');
    expect(birthDateFromCurp('gola850101hdfnrn09')).toBe('1985-01-01');
    // Fecha imposible o CURP incompleta.
    expect(birthDateFromCurp('GOLA851340HDFNRN09')).toBeNull();
    expect(birthDateFromCurp('GOLA850101')).toBeNull();
    expect(birthDateFromCurp('')).toBeNull();
  });

  it('RFC y CURP de la misma persona: 2 primeras letras y fecha', () => {
    expect(rfcMatchesCurp(RFC, CURP)).toBe(true);
    expect(rfcMatchesCurp('goxa850101zz9', CURP)).toBe(true);
    expect(rfcMatchesCurp(RFC_LIDER, CURP)).toBe(false);
    // Una empresa (12) nunca cuadra con una CURP.
    expect(rfcMatchesCurp('TWC150810AB9', CURP)).toBe(false);
  });
});

describe('qué impide guardar', () => {
  it('con lo mínimo y un patrocinador, nada', () => {
    expect(registrationProblems(form())).toEqual({});
    expect(registrationProblems(form({ rfc: 'gola850101ab1', curp: 'gola850101hdfnrn09', birthDate: '1985-01-01' }))).toEqual({});
  });

  it('nombre, apellido, correo y sucursal', () => {
    expect(registrationProblems(form({ firstName: ' a ', lastName: '', email: 'ana@', branchId: '' }))).toEqual({
      firstName: 'Escribe el nombre (al menos 2 letras).',
      lastName: 'Escribe el apellido paterno (al menos 2 letras).',
      email: 'El correo no tiene formato válido.',
      branchId: 'Selecciona la sucursal de registro.',
    });
    expect(registrationProblems(form({ email: '  ' })).email).toBe('Escribe el correo.');
  });

  it('formato de RFC y CURP', () => {
    expect(registrationProblems(form({ rfc: 'GOLA8501' })).rfc).toMatch(/formato correcto/);
    expect(registrationProblems(form({ curp: 'GOLA850101' })).curp).toMatch(/18 caracteres/);
  });

  it('un RFC que no cuadra con la CURP es de otra persona: no pasa sin confirmarlo', () => {
    const foreign = form({ rfc: RFC_LIDER, curp: CURP });
    expect(rfcLooksForeign(foreign)).toBe(true);
    expect(registrationProblems(foreign).rfc).toMatch(/no corresponde a la CURP: parece de otra persona/);
    expect(registrationProblems({ ...foreign, rfcConfirmed: true })).toEqual({});
    // Sin CURP no hay con qué comparar: pasa.
    expect(rfcLooksForeign(form({ rfc: RFC_LIDER }))).toBe(false);
    expect(registrationProblems(form({ rfc: RFC_LIDER }))).toEqual({});
  });

  it('la fecha de nacimiento debe coincidir con la CURP', () => {
    expect(registrationProblems(form({ curp: CURP, birthDate: '1985-01-02' })).birthDate).toBe(
      'No coincide con la CURP (según la CURP nació el 01/01/1985).',
    );
    expect(registrationProblems(form({ curp: CURP, birthDate: '' }))).toEqual({});
  });

  it('un distribuidor sin patrocinador solo si se marca a propósito; un cliente no lo necesita', () => {
    expect(registrationProblems(form({ sponsorId: '' })).sponsor).toMatch(/Busca al patrocinador/);
    expect(registrationProblems(form({ sponsorId: '', withoutSponsor: true }))).toEqual({});
    expect(registrationProblems(form({ sponsorId: '', customerType: 'final_customer' }))).toEqual({});
  });
});

describe('aviso de RFC que ya está en otras cuentas', () => {
  it('solo se pregunta con un RFC completo', () => {
    expect(rfcToCheck('gola-850101 ab1')).toBe(RFC);
    expect(rfcToCheck('GOLA8501')).toBeNull();
    expect(rfcToCheck('')).toBeNull();
  });

  it('dice en cuántas y enseña hasta tres números', () => {
    expect(rfcInUseMessage(0, [])).toBeNull();
    expect(rfcInUseMessage(1, ['1771809'])).toBe('Este RFC ya está en 1 cuenta: #1771809. Verifica que sea de esta persona.');
    expect(rfcInUseMessage(2, ['1001', '1002'])).toBe(
      'Este RFC ya está en 2 cuentas: #1001 y #1002. Verifica que sea de esta persona.',
    );
    expect(rfcInUseMessage(125, ['1001', '1002', '1003', '1004'])).toBe(
      'Este RFC ya está en 125 cuentas: #1001, #1002 y #1003 entre otras. Verifica que sea de esta persona.',
    );
    expect(rfcInUseMessage(4, [null, undefined])).toBe('Este RFC ya está en 4 cuentas. Verifica que sea de esta persona.');
  });
});

describe('lo que se manda al API', () => {
  it('apellido materno, identificadores en mayúsculas y la fecha de la CURP si no se capturó', () => {
    expect(
      buildCreatePayload(
        form({
          firstName: '  Ana   María ',
          lastName: ' Gómez ',
          lastNameMother: ' López ',
          email: ' Ana@Example.com ',
          phone: '+524611234567',
          rfc: 'gola-850101 ab1',
          curp: 'gola850101hdfnrn09',
          taxRegime: '612',
          countryId: 'c-mx',
          kitType: 'premium',
        }),
        PRICE,
      ),
    ).toEqual({
      firstName: 'Ana María',
      lastName: 'Gómez',
      lastNameMother: 'López',
      email: 'ana@example.com',
      phone: '+524611234567',
      birthDate: '1985-01-01',
      rfc: RFC,
      curp: CURP,
      taxRegime: '612',
      priceTypeId: PRICE,
      branchId: BRANCH,
      countryId: 'c-mx',
      customerType: 'distributor',
      sponsorId: SPONSOR,
      kitType: 'premium',
    });
  });

  it('sin vacíos; un cliente no lleva patrocinador ni kit', () => {
    expect(buildCreatePayload(form({ customerType: 'final_customer' }), PRICE)).toEqual({
      firstName: 'Ana',
      lastName: 'Gómez',
      email: 'ana@example.com',
      priceTypeId: PRICE,
      branchId: BRANCH,
      customerType: 'final_customer',
    });
    expect(buildCreatePayload(form({ sponsorId: '', withoutSponsor: true }), PRICE)).toEqual({
      firstName: 'Ana',
      lastName: 'Gómez',
      email: 'ana@example.com',
      priceTypeId: PRICE,
      branchId: BRANCH,
      customerType: 'distributor',
      kitType: 'basic',
    });
  });
});
