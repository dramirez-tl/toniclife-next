// sponsor.test.ts — La liga del distribuidor: forma del número, armado de la liga y memoria de 30 días.

import { describe, expect, it } from 'vitest';
import {
  forgetSponsor,
  healthEvalPath,
  healthEvalUrl,
  HEALTH_SPONSOR_DAYS,
  HEALTH_SPONSOR_KEY,
  normalizeSponsorNumber,
  recallSponsor,
  rememberSponsor,
  sponsorNumberToValidate,
} from './sponsor';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => (data.has(k) ? (data.get(k) as string) : null),
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

describe('normalizeSponsorNumber', () => {
  it('acepta solo dígitos (1 a 12)', () => {
    expect(normalizeSponsorNumber('123456')).toBe('123456');
    expect(normalizeSponsorNumber(' 123456 ')).toBe('123456');
    expect(normalizeSponsorNumber(987)).toBe('987');
    expect(normalizeSponsorNumber('1')).toBe('1');
    expect(normalizeSponsorNumber('123456789012')).toBe('123456789012');
  });

  it('rechaza lo que no es un número de distribuidor', () => {
    for (const bad of ['', '  ', 'abc', '12a', 'TL-MX-00234', '1234567890123', '12 34', '-5', '1.5', null, undefined, {}, []]) {
      expect(normalizeSponsorNumber(bad)).toBeNull();
    }
  });
});

describe('healthEvalPath / healthEvalUrl', () => {
  it('ruta sin locale, con y sin número', () => {
    expect(healthEvalPath('123456')).toBe('/salud/123456');
    expect(healthEvalPath()).toBe('/salud');
    expect(healthEvalPath(null)).toBe('/salud');
    expect(healthEvalPath('no-es-numero')).toBe('/salud');
  });

  it('liga completa por país e idioma', () => {
    expect(
      healthEvalUrl({ origin: 'https://www.ejemplo.test', language: 'es', country: 'MX', sponsorNumber: '123456' }),
    ).toBe('https://www.ejemplo.test/es-mx/salud/123456');
    expect(
      healthEvalUrl({ origin: 'https://www.ejemplo.test/', language: 'en', country: 'US', sponsorNumber: '77' }),
    ).toBe('https://www.ejemplo.test/en-us/salud/77');
    expect(healthEvalUrl({ origin: 'https://www.ejemplo.test', language: 'es', country: 'CO' })).toBe(
      'https://www.ejemplo.test/es-co/salud',
    );
    expect(healthEvalUrl({ origin: 'https://www.ejemplo.test', language: 'es', country: 'GT', sponsorNumber: 'x' })).toBe(
      'https://www.ejemplo.test/es-gt/salud',
    );
  });
});

describe('memoria del distribuidor (30 días)', () => {
  it('recuerda al distribuidor validado y lo devuelve mientras no venza', () => {
    const storage = memoryStorage();
    rememberSponsor({ number: '123456', displayName: 'Ana P.' }, NOW, storage);
    expect(recallSponsor(NOW + 1, storage)).toEqual({ number: '123456', displayName: 'Ana P.' });
    expect(recallSponsor(NOW + HEALTH_SPONSOR_DAYS * DAY - 1, storage)).toEqual({
      number: '123456',
      displayName: 'Ana P.',
    });
  });

  it('vencido se borra y no se devuelve', () => {
    const storage = memoryStorage();
    rememberSponsor({ number: '123456', displayName: 'Ana P.' }, NOW, storage);
    expect(recallSponsor(NOW + HEALTH_SPONSOR_DAYS * DAY, storage)).toBeNull();
    expect(storage.data.has(HEALTH_SPONSOR_KEY)).toBe(false);
  });

  it('un número sin forma válida no se guarda', () => {
    const storage = memoryStorage();
    rememberSponsor({ number: 'abc', displayName: 'X' }, NOW, storage);
    expect(storage.data.size).toBe(0);
  });

  it('contenido ilegible o manipulado se descarta', () => {
    for (const raw of ['{', '"texto"', '{"number":"abc","expiresAt":9999999999999}', '{"number":"12","expiresAt":"mañana"}', 'null']) {
      const storage = memoryStorage({ [HEALTH_SPONSOR_KEY]: raw });
      expect(recallSponsor(NOW, storage)).toBeNull();
      expect(storage.data.has(HEALTH_SPONSOR_KEY)).toBe(false);
    }
  });

  it('el nombre guardado se recorta y un nombre que no es texto queda vacío', () => {
    const storage = memoryStorage();
    rememberSponsor({ number: '5', displayName: 'N'.repeat(200) }, NOW, storage);
    expect(recallSponsor(NOW, storage)?.displayName).toHaveLength(80);
    const tampered = memoryStorage({
      [HEALTH_SPONSOR_KEY]: JSON.stringify({ number: '5', displayName: 42, expiresAt: NOW + DAY }),
    });
    expect(recallSponsor(NOW, tampered)).toEqual({ number: '5', displayName: '' });
  });

  it('sin almacenamiento (navegación privada) no truena', () => {
    expect(() => rememberSponsor({ number: '5', displayName: 'A' }, NOW, null)).not.toThrow();
    expect(recallSponsor(NOW, null)).toBeNull();
    expect(() => forgetSponsor(null)).not.toThrow();
  });

  it('un almacenamiento que lanza al leer o escribir no rompe la evaluación', () => {
    const broken = {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('cuota');
      },
      removeItem: () => {
        throw new Error('bloqueado');
      },
    };
    expect(() => rememberSponsor({ number: '5', displayName: 'A' }, NOW, broken)).not.toThrow();
    expect(recallSponsor(NOW, broken)).toBeNull();
    expect(() => forgetSponsor(broken)).not.toThrow();
  });

  it('forgetSponsor borra el recuerdo', () => {
    const storage = memoryStorage();
    rememberSponsor({ number: '5', displayName: 'A' }, NOW, storage);
    forgetSponsor(storage);
    expect(recallSponsor(NOW, storage)).toBeNull();
  });
});

describe('sponsorNumberToValidate', () => {
  const remembered = { number: '900', displayName: 'Luis R.' };

  it('el número de la liga manda sobre el recordado', () => {
    expect(sponsorNumberToValidate('123456', remembered)).toBe('123456');
  });

  it('sin número en la liga se usa el recordado', () => {
    expect(sponsorNumberToValidate(undefined, remembered)).toBe('900');
    expect(sponsorNumberToValidate(null, remembered)).toBe('900');
  });

  it('una liga con algo que no es número cae al recordado, o a nada', () => {
    expect(sponsorNumberToValidate('hola', remembered)).toBe('900');
    expect(sponsorNumberToValidate('hola', null)).toBeNull();
    expect(sponsorNumberToValidate(undefined, null)).toBeNull();
  });
});
