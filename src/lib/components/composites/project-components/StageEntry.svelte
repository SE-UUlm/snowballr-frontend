<script lang="ts">
    import PaperListEntry from "#lib/components/composites/paper-components/PaperListEntry.svelte";
    import * as Accordion from "#lib/components/primitives/accordion/index.js";
    import Button from "#lib/components/primitives/button/button.svelte";
    import type { Project, Project_Paper } from "#lib/api/types.js";
    import type { ProjectPaperFilter, Stage } from "#lib/model/general.js";
    import { pluralize } from "#lib/utils/common-helper.js";
    import { filterProjectPapers } from "#lib/utils/filters.js";
    import CirclePlus from "@lucide/svelte/icons/circle-plus";
    import { getIsProjectArchivedContext } from "#lib/custom-context/is-project-archived-context.js";
    import AddPaperDialogButton from "#lib/components/composites/project-components/AddPaperDialogButton.svelte";

    interface Props {
        projectId: string;
        stage: Stage;
        selectedPaper?: Project_Paper;
        filter?: ProjectPaperFilter;
        searchText?: string;
        loadingProject: Promise<Project>;
    }

    let {
        projectId,
        stage,
        selectedPaper = $bindable(undefined),
        filter = undefined,
        searchText = undefined,
        loadingProject,
    }: Props = $props();

    let filteredPapers = $derived(filterProjectPapers(stage.papers ?? [], filter, searchText));

    let totalPaperCount = $derived(stage.papers?.length ?? 0);

    let { isProjectArchived } = $derived(getIsProjectArchivedContext());
</script>

<!--
@component
Accordion entry for a stage in the project paper list. It displays the stage number and
the number of papers in the stage. It also displays the number of papers that match the search
and filter criteria if either a search text or a set of filters or both are provided.
It contains a button to add a paper to the stage and a list of papers in the stage.

Usage:
```svelte
    <StageEntry filter={papersFilters} {projectId} {stage} {searchText} bind:selectedPaper />
```
-->
<Accordion.Item value={`stage-${stage.stageIndex}`}>
    <Accordion.Trigger data-testid="stage-entry-trigger">
        <div class="flex w-full flex-row justify-between">
            <span>Stage {stage.stageIndex}</span>
            {#if filteredPapers.length < totalPaperCount}
                <span>
                    ({filteredPapers.length} / {totalPaperCount}
                    {pluralize(totalPaperCount, "paper", "papers")})
                </span>
            {:else}
                <span>({totalPaperCount} {pluralize(stage.papers, "paper", "papers")})</span>
            {/if}
        </div>
    </Accordion.Trigger>
    <Accordion.Content>
        <div class="flex flex-col gap-4 pl-5">
            {#if filteredPapers.length > 0}
                {#each filteredPapers as paper (paper.localId)}
                    <PaperListEntry
                        onClick={() => {
                            selectedPaper = paper;
                        }}
                        {paper}
                        {projectId}
                    />
                {/each}
            {:else if totalPaperCount > 0}
                <span class="text-hint italic">
                    No papers in this stage match your search or filter.
                </span>
            {:else if totalPaperCount === 0}
                <span class="text-hint italic">No papers are currently in this stage.</span>
            {/if}

            {#if !isProjectArchived}
                <div class="flex w-full flex-row gap-2">
                    <Button
                        class="w-full"
                        href={`/project/${projectId}/paper/new?stage=${stage.stageIndex}`}
                    >
                        <CirclePlus strokeWidth="2.5" /> Add New Paper
                    </Button>
                    <AddPaperDialogButton
                        class="w-full"
                        {loadingProject}
                        {projectId}
                        stage={stage.stageIndex}
                    />
                </div>
            {/if}
        </div>
    </Accordion.Content>
</Accordion.Item>
