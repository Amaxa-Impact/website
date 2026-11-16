import { redirect } from "next/navigation";

/** Protected by sign-in, which is what brings a new mentor back to the invite. */
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  redirect(`/mentor-invite/${token}`);
}
