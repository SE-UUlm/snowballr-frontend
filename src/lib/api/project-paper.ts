import type { Paper } from "@se-uulm/snowballr-grpc-client/paper";
import type { Project_Paper } from "@se-uulm/snowballr-grpc-client/project";
import { client } from "#lib/api/client.js";
import { call } from "#lib/api/grpc.js";

/**
 * Loads all papers of a project, from every stage.
 *
 * @param projectId - The ID of the project
 * @returns The papers of the project, possibly none
 */
export async function listProjectPapers(projectId: string): Promise<Project_Paper[]> {
    const { projectPapers } = await call(() =>
        client.getAllProjectPapersForProject({ id: projectId }),
    );
    return projectPapers;
}

/**
 * Loads a project paper by its local ID, the number that identifies it within its project and
 * appears in its URL.
 *
 * @param projectId - The ID of the project
 * @param localId - The local ID of the paper within the project
 * @returns The project paper
 */
export async function getProjectPaperByLocalId(
    projectId: string,
    localId: string,
): Promise<Project_Paper> {
    return call(() =>
        client.getProjectPaperByRelativeId({ projectId, relativeProjectPaperId: localId }),
    );
}

/**
 * Loads the paper that follows a project paper in its project.
 *
 * Rejects with kind `"failed-precondition"` if the paper is the last one of the project.
 *
 * @param projectId - The ID of the project
 * @param paperId - The ID of the project paper
 * @returns The next project paper
 */
export async function getNextPaper(projectId: string, paperId: string): Promise<Project_Paper> {
    return call(() => client.getNextPaper({ projectId: projectId, paperId: paperId }));
}

/**
 * Loads the paper that precedes a project paper in its project.
 *
 * Rejects with kind `"failed-precondition"` if the paper is the first one of the project.
 *
 * @param projectId - The ID of the project
 * @param paperId - The ID of the project paper
 * @returns The previous project paper
 */
export async function getPreviousPaper(projectId: string, paperId: string): Promise<Project_Paper> {
    return call(() => client.getPreviousPaper({ projectId: projectId, paperId: paperId }));
}

/**
 * Loads the next paper in the project of a project paper that the current user can review.
 * Papers with lower local IDs come first.
 *
 * Rejects with kind `"failed-precondition"` if there is no paper left to review.
 *
 * @param projectId - The ID of the project
 * @param paperId - The ID of the project paper
 * @returns The next project paper to review
 */
export async function getNextPaperToReview(
    projectId: string,
    paperId: string,
): Promise<Project_Paper> {
    return call(() => client.getNextPaperToReview({ projectId: projectId, paperId: paperId }));
}

/**
 * Adds a paper to a stage of a project.
 *
 * Adding a paper that is already in the project changes nothing and returns its existing project
 * paper, even if it is in another stage.
 *
 * @param projectId - The ID of the project
 * @param paperId - The ID of the paper
 * @param stage - The stage to add the paper to
 * @returns The new project paper
 */
export async function addPaperToProject(
    projectId: string,
    paperId: string,
    stage: bigint,
): Promise<Project_Paper> {
    return call(() => client.addPaperToProject({ projectId, paperId, stage }));
}

/**
 * Loads the papers of a project that the current user can review.
 *
 * @param projectId - The ID of the project
 * @returns The papers to review, possibly none
 */
export async function getPapersToReview(projectId: string): Promise<Project_Paper[]> {
    const { projectPapers } = await call(() =>
        client.getPapersToReviewForProject({ id: projectId }),
    );
    return projectPapers;
}

/**
 * Searches the SnowballR database for papers that could be added to a project. Papers that are
 * already in the project are left out. The backend decides which fields the query is matched
 * against.
 *
 * @param query - The search query
 * @param projectId - The ID of the project
 * @returns The matching papers, possibly none
 */
export async function searchLocalPaperCandidates(
    query: string,
    projectId: string,
): Promise<Paper[]> {
    const { papers } = await call(() =>
        client.searchLocalProjectPaperCandidates({ query, projectId }),
    );
    return papers;
}

/**
 * Searches the fetchers of a project for papers that could be added to it. Papers that are already
 * in the project are left out. A paper that the SnowballR database doesn't know yet has an empty ID
 * and has to be created before it can be added.
 *
 * @param query - The search query
 * @param projectId - The ID of the project
 * @returns The matching papers, possibly none
 */
export async function searchFetcherPaperCandidates(
    query: string,
    projectId: string,
): Promise<Paper[]> {
    const { papers } = await call(() =>
        client.searchFetcherProjectPaperCandidates({ query, projectId }),
    );
    return papers;
}
