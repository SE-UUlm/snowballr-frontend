<script lang="ts">
    import type { Paper } from "#lib/api/types.js";
    import Button from "#lib/components/primitives/button/button.svelte";
    import CirclePlus from "@lucide/svelte/icons/circle-plus";
    import Trash from "@lucide/svelte/icons/trash";

    interface Props {
        paper: Paper;
        action: "add" | "remove";
        testId: string;
        buttonTestId: string;
        onClick: () => void;
    }

    const { paper, action, testId, buttonTestId, onClick }: Props = $props();

    const authorString = $derived.by(() => {
        const authors = paper.authors.map((it) => `${it.firstName} ${it.lastName}`).join(", ");
        return authors === "" ? "Unknown Authors" : authors;
    });
    const yearAndPublication = $derived(
        `${paper.year}${paper.publicationName ? ` - ${paper.publicationName}` : ""}`,
    );
</script>

<!--
@component
List entry for a project paper candidate.

Usage:
```svelte
    <ProjectPaperCandidate
        action="add"
        buttonTestId="foo"
        onClick={() => console.log("foo")}
        {paper}
        testId="bar"
    />
```
-->
<div
    class="border-muted hover:bg-muted/50 flex flex-row items-center justify-between gap-2 rounded-md border p-2"
    data-testid={testId}
>
    <div class="flex w-full flex-col truncate">
        <span class="truncate text-sm font-semibold" title={paper.title}>{paper.title}</span>

        <span class="text-muted-foreground truncate text-xs" title={authorString}>
            {authorString}
        </span>
        <span class="text-muted-foreground truncate text-xs" title={yearAndPublication}>
            {yearAndPublication}
        </span>
    </div>
    <Button data-testid={buttonTestId} onclick={onClick} size="icon" variant="outline">
        {#if action === "add"}
            <CirclePlus />
        {:else if action === "remove"}
            <Trash class="text-red-400" />
        {/if}
    </Button>
</div>
