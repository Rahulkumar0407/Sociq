import { redirect } from "next/navigation";

interface CreatePageProps {
  searchParams: Promise<{
    publicationId?: string;
    topicId?: string;
    prompt?: string;
  }>;
}

export default async function CreatePage({ searchParams }: CreatePageProps) {
  const params = await searchParams;
  const query = new URLSearchParams();
  query.set("tab", "create");

  if (params.publicationId) query.set("publicationId", params.publicationId);
  if (params.topicId) query.set("topicId", params.topicId);
  if (params.prompt) query.set("prompt", params.prompt);

  redirect(`/dashboard?${query.toString()}`);
}
