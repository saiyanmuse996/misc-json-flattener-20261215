import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";

const NEEDS_QUOTE = /[,"\n\r]/;
const ARRAY_NEEDS_QUOTE = /[",]/;

function esc(s) {
  return NEEDS_QUOTE.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
}

const inName = readdirSync("/input").find((n) => n.endsWith(".in"));
const rows = JSON.parse(readFileSync("/input/" + inName, "utf8"));

const colIndex = new Map(); // dotted name -> column, merges "a.b" with a.b
const colNames = [];
const cellCols = [];
const cellVals = [];
const rowStarts = new Array(rows.length + 1);
// Trie of key paths: each distinct dotted name is built and hashed once,
// however many rows repeat it. A node can be both a branch (object in some
// rows) and a leaf column (scalar/array/null in others).
const root = { kids: new Map(), idx: -1, name: "" };

function walk(obj, node) {
  for (const key in obj) {
    let child = node.kids.get(key);
    if (child === undefined) {
      child = {
        kids: new Map(),
        idx: -1,
        name: node.name === "" ? key : node.name + "." + key,
      };
      node.kids.set(key, child);
    }
    const v = obj[key];
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      walk(v, child);
    } else {
      if (child.idx < 0) {
        let idx = colIndex.get(child.name);
        if (idx === undefined) {
          idx = colNames.length;
          colIndex.set(child.name, idx);
          colNames.push(child.name);
        }
        child.idx = idx;
      }
      cellCols.push(child.idx);
      if (v === null) {
        cellVals.push("");
      } else if (typeof v === "string") {
        cellVals.push(esc(v));
      } else if (typeof v === "object") {
        const s = JSON.stringify(v);
        cellVals.push(
          ARRAY_NEEDS_QUOTE.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s,
        );
      } else {
        cellVals.push(String(v));
      }
    }
  }
}

for (let r = 0; r < rows.length; r++) {
  rowStarts[r] = cellCols.length;
  walk(rows[r], root);
}
rowStarts[rows.length] = cellCols.length;

const sorted = colNames.slice().sort();
const remap = new Array(colNames.length);
for (let i = 0; i < sorted.length; i++) {
  remap[colIndex.get(sorted[i])] = i;
  sorted[i] = esc(sorted[i]);
}

const parts = [sorted.join(","), "\n"];
const nCols = sorted.length;
for (let r = 0; r < rows.length; r++) {
  const line = new Array(nCols);
  for (let i = rowStarts[r], end = rowStarts[r + 1]; i < end; i++) {
    line[remap[cellCols[i]]] = cellVals[i];
  }
  parts.push(line.join(","), "\n");
}

mkdirSync("/output", { recursive: true });
writeFileSync("/output/" + inName.slice(0, -3) + ".out", parts.join(""));
