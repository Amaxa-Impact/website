import { redirect } from "next/navigation";

interface ProgramPageProps {
  params: Promise<{ workspace: string; programId: string }>;
}

/** A program's page now lives at /{organization}/program/{id}. */
export default async function OldProgramPage({ params }: ProgramPageProps) {
  const { workspace, programId } = await params;
  redirect(`/${workspace}/program/${programId}`);
}
