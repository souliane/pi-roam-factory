import { readWritableRepositories } from "./github.ts";
import type { RunProgram } from "./run.ts";
import type { RepositoriesOutput } from "./shapes.ts";

export async function repositories(run: RunProgram): Promise<RepositoriesOutput> {
	return { repositories: await readWritableRepositories(run) };
}
