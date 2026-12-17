// Fastest Bulk IBAN Checksum Validator in Node.
//
// Reads the only file in /input (<id>.in), writes /output/<id>.out with one
// "CC VALID" / "CC INVALID" (or "XX INVALID") line per input line.
//
// Per line: spaces are removed and a-z upper-cased. If the first two
// characters are not both A-Z the answer is XX INVALID. Otherwise the line
// is VALID iff its stripped length is 15..34, it matches
// /^[A-Z]{2}[0-9]{2}[A-Z0-9]+$/, and the ISO 13616 mod-97 check passes
// (first 4 characters moved to the end, A-Z replaced by 10..35, result
// congruent to 1 mod 97). No country list is checked.
//
// Speed notes: one Buffer read, one byte-level pass, no regex and no string
// work per line. The suffix (from character 5 on) is accumulated two
// characters at a time into a running value that is reduced mod 97 only
// when it passes 1e6, so it always stays a small integer. The first four
// characters expand to exactly 6 digits, so the rearranged number is
// suffix * 10^6 + first4, and 10^6 mod 97 = 27. As soon as a line is known
// to be invalid, the rest of it is skipped with the native indexOf.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const names = readdirSync('/input');
let inName = names[0];
for (let k = 0; k < names.length; k++) {
  if (names[k].endsWith('.in')) { inName = names[k]; break; }
}
const a = readFileSync('/input/' + inName);
const n = a.length;

// Output is 9 or 11 bytes per line; grow if a test of very short lines
// ever needs more than the first allocation.
let out = Buffer.allocUnsafe(n > 1048576 ? 1048576 : n + 64);
let o = 0;
let i = 0;

while (i < n) {
  if (o + 11 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2);
    out.copy(bigger);
    out = bigger;
  }

  let c0 = 88; // 'X'
  let c1 = 88;
  let v0 = 0; // value of first letter, 10..35
  let v1 = 0;
  let d2 = 0; // check digits
  let d3 = 0;
  let bad = 0;
  let pos = 4; // stripped characters seen so far
  let acc = 0; // suffix value, reduced mod 97 whenever it passes 1e6
  let havePrefix = 0;

  // Fast path: the common compact "LLDD" start (also covers the first
  // group of a groups-of-four layout). Reading past the end of the buffer
  // yields undefined, which fails every range check, and an LF inside the
  // four bytes fails them too, so short lines fall through safely.
  // (byte | 32) folds A-Z and a-z onto a-z and nothing else into that range.
  const t0 = a[i] | 32;
  const t1 = a[i + 1] | 32;
  const b2 = a[i + 2];
  const b3 = a[i + 3];
  if (t0 >= 97 && t0 <= 122 && t1 >= 97 && t1 <= 122 &&
      b2 >= 48 && b2 <= 57 && b3 >= 48 && b3 <= 57) {
    c0 = t0 - 32;
    c1 = t1 - 32;
    v0 = t0 - 87;
    v1 = t1 - 87;
    d2 = b2 - 48;
    d3 = b3 - 48;
    i += 4;
    havePrefix = 1;
  }

  if (!havePrefix) {
    // General prefix: skip spaces before each of the first four
    // characters. Anything but a letter in the first two places (empty
    // and spaces-only lines included) is XX INVALID; a non-digit in the
    // check-digit places is CC INVALID. Either way the rest of the line
    // is skipped natively.
    let b = a[i];
    while (b === 32) {
      i++;
      if (i >= n) break;
      b = a[i];
    }
    if (i >= n) break; // trailing spaces after the last LF: no more lines
    const g0 = b | 32;
    if (b === 10 || g0 < 97 || g0 > 122) {
      if (b !== 10) {
        const j = a.indexOf(10, i);
        i = j < 0 ? n : j + 1;
      } else {
        i++;
      }
      out[o] = 88; out[o + 1] = 88; out[o + 2] = 32;
      out[o + 3] = 73; out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65;
      out[o + 7] = 76; out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10;
      o += 11;
      continue;
    }
    c0 = g0 - 32;
    v0 = g0 - 87;
    i++;

    while (i < n && a[i] === 32) i++;
    if (i >= n) {
      out[o] = 88; out[o + 1] = 88; out[o + 2] = 32;
      out[o + 3] = 73; out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65;
      out[o + 7] = 76; out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10;
      o += 11;
      break;
    }
    b = a[i];
    const g1 = b | 32;
    if (g1 < 97 || g1 > 122) {
      if (b !== 10) {
        const j = a.indexOf(10, i);
        i = j < 0 ? n : j + 1;
      } else {
        i++;
      }
      out[o] = 88; out[o + 1] = 88; out[o + 2] = 32;
      out[o + 3] = 73; out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65;
      out[o + 7] = 76; out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10;
      o += 11;
      continue;
    }
    c1 = g1 - 32;
    v1 = g1 - 87;
    i++;

    while (i < n && a[i] === 32) i++;
    if (i < n && a[i] >= 48 && a[i] <= 57) {
      d2 = a[i] - 48;
      i++;
    } else {
      bad = 1;
    }
    if (!bad) {
      while (i < n && a[i] === 32) i++;
      if (i < n && a[i] >= 48 && a[i] <= 57) {
        d3 = a[i] - 48;
        i++;
      } else {
        bad = 1;
      }
    }
    if (bad) {
      if (i < n && a[i] !== 10) {
        const j = a.indexOf(10, i);
        i = j < 0 ? n : j + 1;
      } else if (i < n) {
        i++;
      }
      out[o] = c0; out[o + 1] = c1; out[o + 2] = 32;
      out[o + 3] = 73; out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65;
      out[o + 7] = 76; out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10;
      o += 11;
      continue;
    }
  }

  // Suffix: characters from the fifth on, two at a time when both are
  // alphanumeric. A digit contributes one decimal digit, a letter two
  // (its value 10..35), so a pair multiplies acc by 100, 1000 or 10000.
  // acc is at most 1e6 before a step; the letter-letter step first
  // reduces it to at most 1e5, so acc never leaves small-integer range.
  // The length cap is checked whenever acc is reduced (at least every
  // few characters) and again at the end of the line.
  for (;;) {
    if (i >= n) break;
    const b = a[i];
    if (b >= 48 && b <= 57) {
      const b1 = a[i + 1];
      if (b1 >= 48 && b1 <= 57) {
        acc = acc * 100 + b * 10 + b1 - 528; // (b-48)*10 + (b1-48), fewer ops
        i += 2;
        pos += 2;
      } else {
        const t1 = b1 | 32;
        if (t1 >= 97 && t1 <= 122) {
          acc = acc * 1000 + (b - 48) * 100 + (t1 - 87);
          i += 2;
          pos += 2;
        } else {
          acc = acc * 10 + b - 48;
          i++;
          pos++;
        }
      }
    } else {
      const t = b | 32;
      if (t >= 97 && t <= 122) {
        const b1 = a[i + 1];
        if (b1 >= 48 && b1 <= 57) {
          acc = acc * 1000 + (t - 87) * 10 + (b1 - 48);
          i += 2;
          pos += 2;
        } else {
          const t1 = b1 | 32;
          if (t1 >= 97 && t1 <= 122) {
            if (acc > 100000) acc %= 97;
            acc = acc * 10000 + (t - 87) * 100 + (t1 - 87);
            i += 2;
            pos += 2;
          } else {
            acc = acc * 100 + t - 87;
            i++;
            pos++;
          }
        }
      } else if (b === 32) {
        i++;
        continue;
      } else if (b === 10) {
        i++;
        break;
      } else {
        // Punctuation or a non-ASCII byte: pattern fails.
        bad = 1;
        const j = a.indexOf(10, i);
        i = j < 0 ? n : j + 1;
        break;
      }
    }
    if (acc > 1000000) {
      acc %= 97;
      if (pos > 34) {
        bad = 1;
        const j = a.indexOf(10, i);
        i = j < 0 ? n : j + 1;
        break;
      }
    }
  }

  let valid = 0;
  if (!bad && pos >= 15 && pos <= 34) {
    const first4 = ((v0 * 100 + v1) * 10 + d2) * 10 + d3;
    valid = ((acc % 97) * 27 + first4) % 97 === 1 ? 1 : 0;
  }

  out[o] = c0;
  out[o + 1] = c1;
  out[o + 2] = 32;
  if (valid) {
    out[o + 3] = 86; out[o + 4] = 65; out[o + 5] = 76;
    out[o + 6] = 73; out[o + 7] = 68; out[o + 8] = 10;
    o += 9;
  } else {
    out[o + 3] = 73; out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65;
    out[o + 7] = 76; out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10;
    o += 11;
  }
}

const outName = inName.endsWith('.in') ? inName.slice(0, -3) + '.out' : inName + '.out';
try {
  writeFileSync('/output/' + outName, out.subarray(0, o));
} catch (err) {
  if (err && err.code === 'ENOENT') {
    mkdirSync('/output', { recursive: true });
    writeFileSync('/output/' + outName, out.subarray(0, o));
  } else {
    throw err;
  }
}
