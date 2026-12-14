<script lang="ts">
    import { setReviewerLookupContext } from "#lib/custom-context/reviewer-lookup-context.js";
    import ProjectNavigationBar from "#lib/components/composites/navigation-bar/ProjectNavigationBar.svelte";
    import PaperListEntrySkeleton from "#lib/components/composites/paper-components/PaperListEntrySkeleton.svelte";
    import NamedList from "#lib/components/composites/list/NamedList.svelte";
    import { getDisplayPaperId } from "#lib/utils/common-helper.js";
    import PaperListEntry from "#lib/components/composites/paper-components/PaperListEntry.svelte";
    import ProjectInformation from "#lib/components/composites/statistics/ProjectInformation.svelte";
    import StageProgress from "#lib/components/composites/statistics/StageProgress.svelte";
    import { Separator } from "#lib/components/primitives/separator/index.js";

    const { data } = $props();

    // Paper list entries load the avatars of their reviewers, so that each one is requested once
    setReviewerLookupContext();
    const { projectId, loadingProject, openReviews, projectInformation, stageProgress } =
        $derived(data);
</script>

<svelte:head>
    {#await loadingProject}
        <title>Loading Project...</title>
    {:then project}
        <title>{project.name}</title>
    {:catch}
        <title>Project Dashboard</title>
    {/await}
</svelte:head>
<ProjectNavigationBar defaultTabValue="dashboard" {loadingProject} {projectId} />
<main class="mb-10 flex h-full w-full flex-row gap-x-10 overflow-hidden px-5">
    <section class="h-full w-full">
        <NamedList
            emptyHint="No open reviews."
            items={openReviews}
            keySelector={(review) => getDisplayPaperId(review.paper)}
            listName="Open Reviews"
            numberOfSkeletons={10}
            showNumberOfListItems={true}
        >
            {#snippet listItemComponent(componentData)}
                <PaperListEntry {...componentData} />
            {/snippet}
            {#snippet listItemSkeleton()}
                <PaperListEntrySkeleton />
            {/snippet}
        </NamedList>
    </section>
    <section class="flex h-full w-full flex-col gap-y-5">
        <div id="project-information-section" class="flex flex-col gap-y-3">
            <h2>Project Information</h2>
            <Separator />
            <ProjectInformation {projectInformation} />
        </div>
        <div id="stage-progress-section" class="flex flex-col gap-y-3">
            <h2>Stage Status</h2>
            <Separator />
            <StageProgress {stageProgress} />
        </div>
    </section>
</main>
