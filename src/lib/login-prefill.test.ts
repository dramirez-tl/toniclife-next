import { describe, expect, it } from "vitest";
import { readLoginPrefill } from "./login-prefill";

describe("readLoginPrefill: lo que el aviso del portal anterior deja escrito en la entrada", () => {
  it("acepta el número de distribuidor", () => {
    expect(readLoginPrefill("#u=88197")).toBe("88197");
    expect(readLoginPrefill("u=2012345")).toBe("2012345");
  });

  it("acepta el correo, en minúsculas y con sus signos", () => {
    expect(readLoginPrefill("#u=Juana.Perez%40Gmail.com")).toBe(
      "juana.perez@gmail.com",
    );
    // encodeURIComponent manda el "+" como %2B: no debe volverse un espacio.
    expect(
      readLoginPrefill(`#u=${encodeURIComponent("ana+tl@correo.mx")}`),
    ).toBe("ana+tl@correo.mx");
  });

  it("convive con otros datos del fragmento", () => {
    expect(readLoginPrefill("#x=1&u=88197")).toBe("88197");
  });

  it("sin dato no escribe nada", () => {
    expect(readLoginPrefill("")).toBeNull();
    expect(readLoginPrefill(null)).toBeNull();
    expect(readLoginPrefill(undefined)).toBeNull();
    expect(readLoginPrefill("#")).toBeNull();
    expect(readLoginPrefill("#u=")).toBeNull();
    expect(readLoginPrefill("#otra-cosa")).toBeNull();
  });

  it("ignora lo que no es un número ni un correo", () => {
    expect(readLoginPrefill("#u=hola mundo")).toBeNull();
    expect(
      readLoginPrefill("#u=%3Cscript%3Ealert(1)%3C%2Fscript%3E"),
    ).toBeNull();
    expect(readLoginPrefill("#u=javascript:alert(1)")).toBeNull();
    expect(readLoginPrefill("#u=a%40b")).toBeNull();
    expect(readLoginPrefill("#u=%22x%22%40correo.mx")).toBeNull();
    expect(readLoginPrefill("#u=1234567890123")).toBeNull();
    expect(readLoginPrefill(`#u=${"a".repeat(150)}%40correo.mx`)).toBeNull();
  });
});
