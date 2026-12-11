import { skillKey } from "./skill";

export type SkillGroupId = "frontend" | "backend" | "databases" | "tools" | "other";

export const SKILL_GROUP_LABEL: Record<SkillGroupId, string> = {
  frontend: "Frontend",
  backend: "Backend",
  databases: "Databases",
  tools: "Tools & Cloud",
  other: "Other",
};

const ORDER: SkillGroupId[] = ["frontend", "backend", "databases", "tools", "other"];

/** Well-known skills by their key (`skillKey`). Anything not listed is "Other"; nothing is dropped. */
const KNOWN: Record<string, SkillGroupId> = Object.fromEntries(
  (
    [
      ["frontend", ["react", "next.js", "nextjs", "vue", "vue.js", "nuxt", "angular", "svelte", "sveltekit", "html", "css", "sass", "tailwind", "tailwind css", "tailwindcss", "javascript", "typescript", "redux", "jquery", "bootstrap", "shadcn/ui", "figma", "react native", "flutter", "swift", "kotlin", "astro", "remix", "vite", "webpack", "three.js"]],
      ["backend", ["python", "django", "django rest framework", "drf", "flask", "fastapi", "node.js", "nodejs", "node", "express", "express.js", "nestjs", "java", "spring", "spring boot", "c#", ".net", "asp.net", "go", "golang", "rust", "ruby", "ruby on rails", "rails", "php", "laravel", "graphql", "rest", "rest apis", "c", "c++", "elixir", "scala"]],
      ["databases", ["postgresql", "postgres", "mysql", "mariadb", "sqlite", "mongodb", "redis", "sql", "sql server", "oracle", "dynamodb", "firebase", "supabase", "prisma", "elasticsearch", "cassandra", "neo4j"]],
      ["tools", ["git", "github", "gitlab", "docker", "kubernetes", "aws", "azure", "gcp", "google cloud", "vercel", "netlify", "heroku", "terraform", "linux", "ci/cd", "github actions", "jenkins", "nginx", "jest", "vitest", "playwright", "cypress", "stripe", "jira"]],
    ] as const
  ).flatMap(([group, keys]) => keys.map((key) => [key, group])),
);

export function skillGroupOf(label: string): SkillGroupId {
  return KNOWN[skillKey(label)] ?? "other";
}

export type SkillGroup<T> = { id: SkillGroupId; label: string; skills: T[] };

/** The developer's own skills in groups, in a fixed order; empty groups are left out. */
export function groupSkills<T extends { label: string }>(skills: readonly T[]): SkillGroup<T>[] {
  return ORDER.map((id) => ({
    id,
    label: SKILL_GROUP_LABEL[id],
    skills: skills.filter((skill) => skillGroupOf(skill.label) === id),
  })).filter((group) => group.skills.length > 0);
}
