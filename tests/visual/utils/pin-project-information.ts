import type { Page } from "@playwright/test";
import { Project_Information } from "@se-uulm/snowballr-grpc-client/project";
import { Timestamp } from "@se-uulm/snowballr-grpc-client/google/protobuf/timestamp";
import type { DockerBackend } from "#tests/e2e/utils/helper/backend.js";

/**
 * The backend sets a project's creation date and the start of its latest stage from its own clock,
 * which can't be frozen from the test. The dashboard shows these dates and derives further values
 * from them (days in stage, estimated remaining time), so the text and therefore the layout would
 * change every day.
 *
 * This intercepts `GetProjectInformation` responses and replaces both timestamps with fixed values.
 * It must be registered after `DockerBackend.setupRouting`, so that it takes precedence.
 *
 * @param page - the page whose requests are intercepted
 * @param backend - the backend the request is sent to
 * @param dates - the fixed dates to report
 */
export async function pinProjectInformation(
    page: Page,
    backend: DockerBackend,
    dates: { creationDate: Date; lastStageStarted: Date },
) {
    await page.route("**/snowballr.SnowballR/GetProjectInformation", (route) =>
        backend.respond(page.context(), route, (message) => {
            const information = Project_Information.fromBinary(message);
            information.creationDate = Timestamp.fromDate(dates.creationDate);
            information.lastStageStarted = Timestamp.fromDate(dates.lastStageStarted);
            return Project_Information.toBinary(information);
        }),
    );
}
