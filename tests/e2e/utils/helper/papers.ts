import { randomUUID } from "node:crypto";
import type { Paper } from "@se-uulm/snowballr-grpc-client/paper";
import { createPaper } from "#tests/model-builder.js";

/**
 * Builds a paper to create through the API, like `createPaper` of the model builder, but with a DOI
 * of its own: the backend checks the format of external IDs and allows each one for a single paper,
 * across all tests that share the worker's backend. It cites no papers, as the backend ignores
 * `backwardReferencedIds` (see `DockerBackend.addCitation`).
 *
 * @param paper - the values that differ from the model builder's paper
 */
export function createUniquePaper(paper: Partial<Paper> = {}): Paper {
    return createPaper({
        externalIds: [{ type: "DOI", displayType: "DOI", value: `10.5555/e2e.${randomUUID()}` }],
        backwardReferencedIds: [],
        ...paper,
    });
}
