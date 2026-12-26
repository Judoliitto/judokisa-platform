import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { encodeEntryId } from "@judokisa/format";
import { judoShiaiCsv, type JudoShiaiRow } from "../src/registration/judoshiai-csv.ts";

const eetu: JudoShiaiRow = {
  entryId: "0193a5c0-0000-7000-8000-000000004901",
  lastName: "Lehtinen",
  firstName: "Eetu",
  birthYear: 2017,
  grade: "kyu6",
  club: "Vantaan Jukara",
  nationality: null,
  categoryCode: "P11",
  weightClass: "-30",
  gender: "man",
};
const code = encodeEntryId(eetu.entryId);
const lines = (row: Partial<JudoShiaiRow>) => judoShiaiCsv([{ ...eetu, ...row }]).split("\r\n");

describe("judoShiaiCsv", () => {
  it("writes the columns of BR-REG-114 under a header line", () => {
    assert.deepEqual(lines({}), [
      "Last name,First name,Year of birth,Grade,Club,Country,Category,Weight class (not weight),ID,Sex",
      `Lehtinen,Eetu,2017,6.kyu,Vantaan Jukara,FIN,P11-30,-30,${code},M`,
      "",
    ]);
  });

  it("leaves what is not known empty", () => {
    const row = lines({ birthYear: null, grade: null, club: null, gender: "unspecified" })[1];
    assert.equal(row, `Lehtinen,Eetu,,,,FIN,P11-30,-30,${code},`);
  });

  it("writes dan grades, a woman, another country and an open-ended weight class", () => {
    const row = lines({ grade: "dan2", gender: "woman", nationality: "SWE", weightClass: "+100" });
    assert.equal(row[1], `Lehtinen,Eetu,2017,2.dan,Vantaan Jukara,SWE,P11+100,+100,${code},F`);
  });

  it("names the class without a space, and an open class by the category alone", () => {
    assert.equal(lines({ weightClass: "open" })[1]?.split(",")[6], "P11");
    assert.equal(lines({ categoryCode: "T18", weightClass: "-57" })[1]?.split(",")[6], "T18-57");
  });

  it("starts with no byte order mark", () => {
    assert.ok(judoShiaiCsv([eetu]).startsWith("Last name,"));
  });

  it("keeps a spreadsheet from reading typed text as a formula", () => {
    for (const start of ["=", "+", "-", "@", " =", "\t=", "\r\n+", "\u{FEFF}=", "＝", "=-@ +"]) {
      const row = lines({ lastName: `${start}Lehtinen`, firstName: `${start}Eetu` })[1];
      assert.ok(row?.startsWith("Lehtinen,Eetu,"), JSON.stringify(start));
    }
    const row = lines({ club: "=1+1", categoryCode: "-P11", weightClass: "=1+1" })[1];
    assert.equal(row, `Lehtinen,Eetu,2017,6.kyu,1+1,FIN,P11,1+1,${code},M`);
  });

  it("never writes a quote character or a line break inside a value", () => {
    const [, row, end] = lines({ lastName: 'Lehtinen "Eetu"\r\nVirtanen', club: "Jukara, Vantaa" });
    assert.equal(
      row,
      `Lehtinen 'Eetu' Virtanen,Eetu,2017,6.kyu,"Jukara, Vantaa",FIN,P11-30,-30,${code},M`,
    );
    assert.equal(end, "");
  });

  it("turns semicolons into commas, so no cell starts after one", () => {
    assert.match(lines({ firstName: "Eetu;=1+1" })[1] ?? "", /^Lehtinen,"Eetu,=1\+1",2017,/);
  });
});
