/*
Checks that every installed package (direct and transitive) uses an allowed license.

Usage:
    node scripts/check-licenses.js --onlyAllow '<license>;<license>;...' [--excludePackages '<name>@<version>;...'] [--summary]

The packages and their licenses come from `pnpm licenses list`, as `license-checker` only finds the top-level
packages in pnpm's `node_modules` layout. The flags and their matching follow `license-checker`'s: a package is
allowed if its license string contains one of the allowed licenses.
 */
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";

const { values } = parseArgs({
    options: {
        onlyAllow: { type: "string" },
        excludePackages: { type: "string", default: "" },
        summary: { type: "boolean", default: false },
    },
});

/** Splits a `;`-separated flag value into its trimmed, non-empty entries. */
function splitList(value) {
    return value
        .split(";")
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0);
}

if (values.onlyAllow === undefined) {
    console.error("Missing the --onlyAllow flag.");
    process.exit(1);
}

const allowedLicenses = splitList(values.onlyAllow);
const excludedPackages = new Set(splitList(values.excludePackages));

/** @type {Record<string, { name: string, versions: string[] }[]>} */
const packagesByLicense = JSON.parse(
    execFileSync("pnpm", ["licenses", "list", "--json"], {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
    }),
);

const violations = [];
const packageCountByLicense = new Map();

for (const [license, packages] of Object.entries(packagesByLicense)) {
    const isAllowed = allowedLicenses.some((allowed) => license.includes(allowed));

    for (const { name, versions } of packages) {
        for (const version of versions) {
            const id = `${name}@${version}`;
            if (excludedPackages.has(id)) {
                continue;
            }

            packageCountByLicense.set(license, (packageCountByLicense.get(license) ?? 0) + 1);
            if (!isAllowed) {
                violations.push(`Package "${id}" is licensed under "${license}".`);
            }
        }
    }
}

if (values.summary) {
    const entries = [...packageCountByLicense].sort(([, a], [, b]) => b - a);
    entries.forEach(([license, count], index) => {
        console.log(`${index === entries.length - 1 ? "└─" : "├─"} ${license}: ${count}`);
    });
}

if (violations.length > 0) {
    console.error(
        `\n${violations.join("\n")}\nThese licenses are not permitted by the --onlyAllow flag.`,
    );
    process.exit(1);
}
