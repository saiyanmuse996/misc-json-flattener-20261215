import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";

// Quote a CSV field only when it holds a comma, quote, LF or CR;
// double any quotes inside. The quote check comes first so the
// common no-quote path never pays for replaceAll.
const NEEDS_QUOTE = /[,\n\r]/;
function esc(s) {
  if (s.indexOf('"') >= 0) return '"' + s.replaceAll('"', '""') + '"';
  return NEEDS_QUOTE.test(s) ? '"' + s + '"' : s;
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
// rows) and a leaf column (scalar/array/null in others). Children live in
// null-prototype objects so keys like __proto__ are ordinary entries.
const root = { kids: Object.create(null), idx: -1, name: "" };

function walk(obj, node) {
  for (const key in obj) {
    let child = node.kids[key];
    if (child === undefined) {
      child = {
        kids: Object.create(null),
        idx: -1,
        name: node.name === "" ? key : node.name + "." + key,
      };
      node.kids[key] = child;
    }
    const v = obj[key];
    const t = typeof v;
    if (t === "object" && v !== null && !Array.isArray(v)) {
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
      if (t === "string") {
        cellVals.push(esc(v));
      } else if (v === null) {
        cellVals.push("");
      } else if (t === "object") {
        // Array cell: compact JSON, quoted when it holds a comma or quote.
        const s = JSON.stringify(v);
        cellVals.push(
          s.indexOf('"') >= 0
            ? '"' + s.replaceAll('"', '""') + '"'
            : s.indexOf(",") >= 0
              ? '"' + s + '"'
              : s,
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
const nCols = sorted.length;
const remap = new Int32Array(nCols);
for (let i = 0; i < nCols; i++) {
  remap[colIndex.get(sorted[i])] = i;
  sorted[i] = esc(sorted[i]);
}
for (let i = 0; i < cellCols.length; i++) cellCols[i] = remap[cellCols[i]];

// Emit rows as comma runs between the cells a row actually has, slicing
// one prebuilt comma string, instead of joining a sparse array of every
// column for every row. Sparse rows insertion-sort their few cells by
// column; dense rows stamp their cells into a column array and scan it.
const commaStr = ",".repeat(nCols);
const parts = [sorted.join(","), "\n"];
const idx = new Int32Array(Math.max(64, cellCols.length));
const valAt = new Array(nCols);
const stamp = new Int32Array(nCols);
for (let r = 0; r < rows.length; r++) {
  const a = rowStarts[r];
  const m = rowStarts[r + 1] - a;
  let prev = -1;
  if (m * 3 > nCols) {
    for (let i = a; i < a + m; i++) {
      valAt[cellCols[i]] = cellVals[i];
      stamp[cellCols[i]] = r + 1;
    }
    for (let c = 0; c < nCols; c++) {
      if (stamp[c] === r + 1) {
        parts.push(commaStr.slice(0, prev < 0 ? c : c - prev), valAt[c]);
        prev = c;
      }
    }
  } else {
    for (let i = 0; i < m; i++) idx[i] = a + i;
    for (let i = 1; i < m; i++) {
      const v = idx[i];
      const cv = cellCols[v];
      let j = i - 1;
      while (j >= 0 && cellCols[idx[j]] > cv) {
        idx[j + 1] = idx[j];
        j--;
      }
      idx[j + 1] = v;
    }
    for (let j = 0; j < m; j++) {
      const c = cellCols[idx[j]];
      parts.push(commaStr.slice(0, prev < 0 ? c : c - prev), cellVals[idx[j]]);
      prev = c;
    }
  }
  parts.push(
    commaStr.slice(0, prev < 0 ? Math.max(0, nCols - 1) : nCols - 1 - prev),
    "\n",
  );
}

const outPath = "/output/" + inName.slice(0, -3) + ".out";
try {
  writeFileSync(outPath, parts.join(""));
} catch {
  mkdirSync("/output", { recursive: true });
  writeFileSync(outPath, parts.join(""));
}
