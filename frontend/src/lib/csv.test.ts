import { describe, expect, it } from "vitest";

import { toCsv } from "./csv";

describe("CSV", () => {
  it("writes what a Spanish spreadsheet reads", () => {
    expect(toCsv([["Valor", "Total"], ["Ebro; S.A.", 1234.5], ['La "Uno"', null], ["Baja", -3.25]])).toBe(
      'Valor;Total\r\n"Ebro; S.A.";1234,5\r\n"La ""Uno""";\r\nBaja;-3,25\r\n',
    );
  });

  it("does not let a name run as a formula", () => {
    expect(toCsv([["=HYPERLINK(1)", "@x"]])).toBe("'=HYPERLINK(1);'@x\r\n");
  });
});
