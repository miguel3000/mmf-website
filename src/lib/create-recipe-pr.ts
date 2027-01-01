import { Octokit } from "@octokit/rest";

const OWNER = "miguel3000";
const REPO = "mmf-website";

interface RecipePrData {
  title: string;
  pdfBytes: Uint8Array;
  categories: Record<string, string[]>;
  branchName: string;
}

export async function createRecipePr(data: RecipePrData): Promise<string> {
  const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });

  // Get the latest commit on main
  const { data: ref } = await octokit.git.getRef({
    owner: OWNER,
    repo: REPO,
    ref: "heads/main",
  });
  const baseSha = ref.object.sha;

  // Create a new branch
  await octokit.git.createRef({
    owner: OWNER,
    repo: REPO,
    ref: `refs/heads/${data.branchName}`,
    sha: baseSha,
  });

  // Get the current categories file
  const { data: catFile } = await octokit.repos.getContent({
    owner: OWNER,
    repo: REPO,
    path: "public/recipe-categories.json",
    ref: "main",
  });
  const catSha = "sha" in catFile ? catFile.sha : undefined;

  // Upload the PDF
  const pdfPath = `public/recepten/${data.title}.pdf`;
  await octokit.repos.createOrUpdateFileContents({
    owner: OWNER,
    repo: REPO,
    path: pdfPath,
    message: `Add recipe: ${data.title}`,
    content: Buffer.from(data.pdfBytes).toString("base64"),
    branch: data.branchName,
  });

  // Update categories
  const categoriesContent = Buffer.from(
    JSON.stringify(data.categories, null, 2),
  ).toString("base64");
  await octokit.repos.createOrUpdateFileContents({
    owner: OWNER,
    repo: REPO,
    path: "public/recipe-categories.json",
    message: `Add category for: ${data.title}`,
    content: categoriesContent,
    sha: catSha,
    branch: data.branchName,
  });

  // Create PR
  const { data: pr } = await octokit.pulls.create({
    owner: OWNER,
    repo: REPO,
    title: `Nieuw recept: ${data.title}`,
    body: `Automatisch toegevoegd via recepten upload.\n\n**Recept:** ${data.title}\n**PDF:** ${pdfPath}`,
    head: data.branchName,
    base: "main",
  });

  return pr.html_url;
}
