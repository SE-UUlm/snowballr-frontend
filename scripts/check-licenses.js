/*
Checks that every installed package (direct and transitive) uses an allowed license, and prints how many
packages use each license.

Usage:
    node scripts/check-licenses.js

The packages and their licenses come from `pnpm licenses list`. A license is an SPDX expression such as
`MIT`, `(MIT OR Apache-2.0)` or `(Apache-2.0 AND BSD-3-Clause)`, and is allowed if
- a single license is in `ALLOWED_LICENSES`,
- for `A OR B`, at least one of `A` and `B` is allowed (we may pick either),
- for `A AND B`, both `A` and `B` are allowed (we must comply with both),
- for `A WITH exception`, `A` is allowed (an exception only grants additional permissions).
A missing, unknown or non-SPDX license is not allowed.
 */
import { execFileSync } from "node:child_process";

/**
 * SPDX identifiers of the licenses that dependencies may use. They have to be compatible with our
 * GPL-3.0-or-later license. Identifiers are matched exactly, see https://spdx.org/licenses/.
 */
const ALLOWED_LICENSES = new Set([
    // Copyleft
    "AGPL-3.0-only",
    "AGPL-3.0-or-later",
    "GPL-2.0-or-later",
    "GPL-3.0-only",
    "GPL-3.0-or-later",
    "LGPL-2.1-only",
    "LGPL-2.1-or-later",
    "LGPL-3.0-only",
    "LGPL-3.0-or-later",
    "MPL-2.0",

    // Permissive
    "0BSD",
    "Apache-2.0",
    "Artistic-2.0",
    "BlueOak-1.0.0",
    "BSD-2-Clause",
    "BSD-3-Clause",
    "BSD-3-Clause-Clear",
    "BSL-1.0",
    "CECILL-2.0",
    "ClArtistic",
    "ECL-2.0",
    "EFL-2.0",
    "EUDatagrid",
    "FTL",
    "HPND",
    "IJG",
    "iMatix",
    "Imlib2",
    "Intel",
    "ISC",
    "MIT",
    "MIT-0",
    "NCSA",
    "OLDAP-2.7",
    "Python-2.0",
    "Ruby",
    "SGI-B-2.0",
    "SMLNJ",
    "UPL-1.0",
    "Vim",
    "W3C",
    "WTFPL",
    "X11",
    "XFree86-1.1",
    "Zlib",
    "ZPL-2.0",
    "ZPL-2.1",

    // Public domain and content licenses
    "CC-BY-4.0",
    "CC0-1.0",
    "Unlicense",
]);

/**
 * Returns whether the SPDX license expression is allowed, see the rules at the top of this file.
 *
 * @param expression an SPDX license expression, e.g. `(MIT OR Apache-2.0)`
 * @throws Error if the expression is not a valid SPDX license expression
 */
function isAllowed(expression) {
    const tokens = expression.match(/[()]|[^\s()]+/g) ?? [];
    let position = 0;

    const peekOperator = () => tokens[position]?.toUpperCase();

    const fail = (message) => {
        throw new Error(`${message} in "${expression}"`);
    };

    // term = "(" orExpression ")" | license ["WITH" exception]
    const parseTerm = () => {
        const token = tokens[position++];
        if (token === undefined) {
            fail("Unexpected end");
        }
        if (token === "(") {
            const allowed = parseOr();
            if (tokens[position++] !== ")") {
                fail("Missing closing parenthesis");
            }
            return allowed;
        }
        if (token === ")" || ["AND", "OR", "WITH"].includes(token.toUpperCase())) {
            fail(`Unexpected "${token}"`);
        }
        if (peekOperator() === "WITH") {
            position++;
            if (tokens[position++] === undefined) {
                fail("Missing exception after WITH");
            }
        }
        return ALLOWED_LICENSES.has(token);
    };

    // andExpression = term ("AND" term)*
    const parseAnd = () => {
        let allowed = parseTerm();
        while (peekOperator() === "AND") {
            position++;
            // Parse the right side before combining, so that a syntax error in it is never skipped.
            const right = parseTerm();
            allowed = allowed && right;
        }
        return allowed;
    };

    // orExpression = andExpression ("OR" andExpression)*
    const parseOr = () => {
        let allowed = parseAnd();
        while (peekOperator() === "OR") {
            position++;
            const right = parseAnd();
            allowed = allowed || right;
        }
        return allowed;
    };

    const allowed = parseOr();
    if (position < tokens.length) {
        fail(`Unexpected "${tokens[position]}"`);
    }
    return allowed;
}

/** @type {Record<string, { name: string, versions: string[] }[]>} */
const packagesByLicense = JSON.parse(
    execFileSync("pnpm", ["licenses", "list", "--json"], {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
    }),
);

const violations = [];
const packageCountByLicense = [];

for (const [license, packages] of Object.entries(packagesByLicense)) {
    let allowed;
    let reason = "which is not allowed";
    try {
        allowed = isAllowed(license);
    } catch (error) {
        allowed = false;
        reason = `which is not a valid SPDX license expression (${error.message})`;
    }

    const ids = packages.flatMap(({ name, versions }) =>
        versions.map((version) => `${name}@${version}`),
    );
    packageCountByLicense.push([license, ids.length]);
    if (!allowed) {
        violations.push(
            ...ids.map((id) => `Package "${id}" is licensed under "${license}", ${reason}.`),
        );
    }
}

packageCountByLicense.sort(([, a], [, b]) => b - a);
packageCountByLicense.forEach(([license, count], index) => {
    console.log(`${index === packageCountByLicense.length - 1 ? "└─" : "├─"} ${license}: ${count}`);
});

if (violations.length > 0) {
    console.error(
        `\n${violations.join("\n")}\n` +
            "If such a license is compatible, add it to ALLOWED_LICENSES in scripts/check-licenses.js.",
    );
    process.exit(1);
}
