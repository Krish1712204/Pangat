import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { compareLabels, listNames, parseTableNames } from "./table-names.ts";

function names(input: string) {
  const result = parseTableNames(input);
  assert.ok(result.ok, `expected "${input}" to work, got: ${result.ok ? "" : result.error}`);
  return result;
}

function refused(input: unknown) {
  const result = parseTableNames(input);
  assert.equal(result.ok, false, `expected ${JSON.stringify(input)} to be refused`);
  return result.ok ? "" : result.error;
}

describe("parseTableNames", () => {
  it("reads one name and tidies spaces", () => {
    assert.deepEqual(names("  Patio   2 ").names, ["Patio 2"]);
    assert.deepEqual(names("Terrace").names, ["Terrace"]);
  });

  it("reads a range written in different ways", () => {
    const ten = ["Table 1", "Table 2", "Table 3", "Table 4", "Table 5", "Table 6", "Table 7", "Table 8", "Table 9", "Table 10"];
    assert.deepEqual(names("Table 1 to 10").names, ten);
    assert.deepEqual(names("Table 1-10").names, ten);
    assert.deepEqual(names("Table 1 – 10").names, ten);
    assert.deepEqual(names("table 1 TO 10").names.length, 10);
    assert.deepEqual(names("Table 1 to Table 10").names, ten);
    assert.deepEqual(names("1 to 3").names, ["1", "2", "3"]);
    assert.deepEqual(names("T1 to 3").names, ["T1", "T2", "T3"]);
  });

  it("keeps leading zeros in a range", () => {
    assert.deepEqual(names("Table 08 to 11").names, ["Table 08", "Table 09", "Table 10", "Table 11"]);
  });

  it("Table 5 to 5 is one table", () => {
    assert.deepEqual(names("Table 5 to 5").names, ["Table 5"]);
  });

  it("Table 10 to 1 is refused with a suggestion", () => {
    assert.equal(refused("Table 10 to 1"), '"Table 10 to 1" counts backwards. Did you mean Table 1 to 10?');
  });

  it("a range over 100 is refused", () => {
    assert.equal(refused("Table 1 to 101"), "That is 101 tables. You can add at most 100 at once.");
    assert.equal(refused("Table 1 to 999999"), "That is 999999 tables. You can add at most 100 at once.");
    assert.deepEqual(names("Table 1 to 100").names.length, 100);
  });

  it("more than 100 across a list is refused", () => {
    assert.match(refused("A 1 to 60, B 1 to 60"), /at most 100 at once/);
  });

  it("reads a list with commas and mixes ranges", () => {
    assert.deepEqual(names("Bar 1, Bar 2, Terrace").names, ["Bar 1", "Bar 2", "Terrace"]);
    assert.deepEqual(names("Table 1 to 2, Patio, , Garden 1-2,").names, ["Table 1", "Table 2", "Patio", "Garden 1", "Garden 2"]);
  });

  it("the same name twice in one list is added once and reported", () => {
    const result = names("Bar 1, bar  1, Bar 2, BAR 1");
    assert.deepEqual(result.names, ["Bar 1", "Bar 2"]);
    assert.deepEqual(result.repeated, ["bar 1"]);
    const overlap = names("Table 1 to 3, Table 2");
    assert.deepEqual(overlap.names, ["Table 1", "Table 2", "Table 3"]);
    assert.deepEqual(overlap.repeated, ["Table 2"]);
  });

  it("gives a friendly message when the input makes no sense", () => {
    const how = "Type one name like Table 1, a range like Table 1 to 10, or names with commas like Bar 1, Bar 2.";
    assert.equal(refused(""), how);
    assert.equal(refused("   "), how);
    assert.equal(refused(",,, ,"), how);
    assert.equal(refused(undefined), how);
    assert.equal(refused("Table 1 to"), '"Table 1 to" is not clear. Write a range like Table 1 to 10.');
    assert.equal(refused("Table to 10"), '"Table to 10" is not clear. Write a range like Table 1 to 10.');
    assert.equal(refused("Table 1 -"), '"Table 1 -" is not clear. Write a range like Table 1 to 10.');
    assert.equal(refused("to 5"), '"to 5" is not clear. Write a range like Table 1 to 10.');
    assert.equal(refused("Table 1 to Bar 5"), '"Table 1 to Bar 5" is not clear. Write a range like Table 1 to 10.');
    assert.equal(refused("Table 1 to 12345678"), 'The numbers in "Table 1 to 12345678" are too big.');
  });

  it("refuses names that are too long", () => {
    assert.match(refused("A table name that is far too long to print"), /too long/);
    assert.match(refused("A very long table name number 1 to 2"), /too long/);
  });

  it("allows ordinary names that contain the word to", () => {
    assert.deepEqual(names("Window to the sea").names, ["Window to the sea"]);
  });
});

describe("compareLabels", () => {
  it("sorts naturally: 2 before 10, ignoring capitals", () => {
    const sorted = ["Table 10", "table 2", "Bar", "Table 1", "Table 21", "Table 3"].sort(compareLabels);
    assert.deepEqual(sorted, ["Bar", "Table 1", "table 2", "Table 3", "Table 10", "Table 21"]);
  });
});

describe("listNames", () => {
  it("joins names for messages", () => {
    assert.equal(listNames(["Table 3"]), "Table 3");
    assert.equal(listNames(["Table 3", "Table 7"]), "Table 3 and Table 7");
    assert.equal(listNames(["A", "B", "C", "D"], 2), "A, B and 2 more");
  });
});
