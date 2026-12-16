import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  clearPendingEmailLink,
  keepEmailLinkCode,
  onlyCodeDigits,
  readEmailLinkCode,
  readKeptEmailLinkCode,
  readPendingEmailLink,
  resendWait,
  savePendingEmailLink,
  shouldResumeEmailLink,
} from "./email-link-pending";

const NOW = Date.UTC(2026, 11, 16, 2, 0, 0);
const MINUTE = 60_000;

const LOGIN = {
  requiresEmailLink: true as const,
  linkToken: "permiso",
  distributorName: "Persona De Prueba",
  legacyId: "900000991",
};

function memoryBox() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

const g = globalThis as unknown as { window?: unknown };
let local: ReturnType<typeof memoryBox>;
/** Cerrar la pestaña y volver a abrir el sitio: la pestaña nueva no trae lo de la anterior. */
const reopenBrowserTab = () => {
  g.window = { localStorage: local, sessionStorage: memoryBox() };
};

beforeEach(() => {
  local = memoryBox();
  reopenBrowserTab();
});
afterEach(() => {
  delete g.window;
});

describe("paso pendiente de vincular el correo", () => {
  it("con el código enviado sobrevive a que se cierre la pantalla", () => {
    savePendingEmailLink(
      { ...LOGIN, codeSentTo: "persona@correo.test", codeSentAt: NOW },
      NOW,
    );
    reopenBrowserTab();
    expect(readPendingEmailLink(NOW + 5 * MINUTE)).toMatchObject({
      linkToken: "permiso",
      codeSentTo: "persona@correo.test",
      codeSentAt: NOW,
      savedAt: NOW,
    });
  });

  it("sin código enviado se queda en la pestaña: no hay nada que retomar", () => {
    savePendingEmailLink(LOGIN, NOW);
    expect(readPendingEmailLink(NOW)).toMatchObject({ linkToken: "permiso" });
    reopenBrowserTab();
    expect(readPendingEmailLink(NOW)).toBeNull();
  });

  it("vence a la hora de haber entrado, aunque el código se haya reenviado después", () => {
    const first = savePendingEmailLink(LOGIN, NOW);
    savePendingEmailLink(
      {
        ...first,
        codeSentTo: "persona@correo.test",
        codeSentAt: NOW + 50 * MINUTE,
      },
      NOW + 50 * MINUTE,
    );
    expect(readPendingEmailLink(NOW + 59 * MINUTE)).not.toBeNull();
    expect(readPendingEmailLink(NOW + 61 * MINUTE)).toBeNull();
    expect(local.getItem("emailLinkRequired")).toBeNull();
  });

  it("si entra otra persona en el mismo equipo, reemplaza lo de la anterior", () => {
    savePendingEmailLink({ ...LOGIN, codeSentTo: "persona@correo.test" }, NOW);
    savePendingEmailLink(
      { ...LOGIN, linkToken: "otro", legacyId: "900000992" },
      NOW,
    );
    expect(readPendingEmailLink(NOW)?.linkToken).toBe("otro");
    reopenBrowserTab();
    expect(readPendingEmailLink(NOW)).toBeNull();
  });

  it("al terminar o salir no queda rastro", () => {
    savePendingEmailLink({ ...LOGIN, codeSentTo: "persona@correo.test" }, NOW);
    keepEmailLinkCode("123456");
    clearPendingEmailLink();
    expect(readPendingEmailLink(NOW)).toBeNull();
    expect(readKeptEmailLinkCode()).toBeNull();
  });

  it("no truena con datos dañados ni sin almacenamiento", () => {
    local.setItem("emailLinkRequired", "{roto");
    expect(readPendingEmailLink(NOW)).toBeNull();
    local.setItem("emailLinkRequired", "null");
    expect(readPendingEmailLink(NOW)).toBeNull();
    g.window = {
      get localStorage(): Storage {
        throw new Error("bloqueado");
      },
      get sessionStorage(): Storage {
        throw new Error("bloqueado");
      },
    };
    expect(savePendingEmailLink(LOGIN, NOW).linkToken).toBe("permiso");
    expect(readPendingEmailLink(NOW)).toBeNull();
    expect(() => clearPendingEmailLink()).not.toThrow();
  });

  it("con el almacenamiento del navegador lleno, usa el de la pestaña", () => {
    local.setItem = () => {
      throw new Error("lleno");
    };
    savePendingEmailLink({ ...LOGIN, codeSentTo: "persona@correo.test" }, NOW);
    expect(readPendingEmailLink(NOW)?.codeSentTo).toBe("persona@correo.test");
  });
});

describe("retomar desde la pantalla de entrada", () => {
  const pending = savePendingEmailLink(
    { ...LOGIN, codeSentTo: "persona@correo.test" },
    NOW,
  );

  it("sí, si ya se le envió el código", () => {
    expect(shouldResumeEmailLink(pending, null)).toBe(true);
    expect(shouldResumeEmailLink(pending, "900000991")).toBe(true);
    expect(shouldResumeEmailLink(pending, "persona@correo.test")).toBe(true);
  });

  it("no, si llega el número de otra persona o no se ha enviado", () => {
    expect(shouldResumeEmailLink(pending, "900000992")).toBe(false);
    expect(
      shouldResumeEmailLink({ ...pending, codeSentTo: undefined }, null),
    ).toBe(false);
    expect(shouldResumeEmailLink(null, null)).toBe(false);
  });
});

describe("código", () => {
  it("lee el del botón del correo y descarta lo demás", () => {
    expect(readEmailLinkCode("#c=012345")).toBe("012345");
    expect(readEmailLinkCode("#c=12345")).toBeNull();
    expect(readEmailLinkCode("#c=1234567")).toBeNull();
    expect(readEmailLinkCode("#c=12a456")).toBeNull();
    expect(readEmailLinkCode("#u=123456")).toBeNull();
    expect(readEmailLinkCode("")).toBeNull();
    expect(readEmailLinkCode(null)).toBeNull();
  });

  it("se conserva mientras vuelve a entrar", () => {
    expect(readKeptEmailLinkCode()).toBeNull();
    keepEmailLinkCode("123456");
    expect(readKeptEmailLinkCode()).toBe("123456");
    keepEmailLinkCode(null);
    expect(readKeptEmailLinkCode()).toBeNull();
  });

  it("acepta el código pegado con espacios o texto", () => {
    expect(onlyCodeDigits(" 123 456 ")).toBe("123456");
    expect(onlyCodeDigits("Código: 123456.")).toBe("123456");
    expect(onlyCodeDigits("12345678")).toBe("123456");
    expect(onlyCodeDigits("abc")).toBe("");
  });

  it("espera 30 segundos entre envíos", () => {
    expect(resendWait(undefined, NOW)).toBe(0);
    expect(resendWait(NOW, NOW)).toBe(30);
    expect(resendWait(NOW, NOW + 12_500)).toBe(18);
    expect(resendWait(NOW, NOW + 31_000)).toBe(0);
    // Reloj del celular atrasado: nunca bloquea más de 30 s.
    expect(resendWait(NOW + 10 * MINUTE, NOW)).toBe(30);
  });
});
