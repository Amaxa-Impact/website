import { withAuth } from "@workos-inc/authkit-nextjs";

import { HomeClient } from "./_components/home-client";
import { HomeLanding } from "./_components/home-landing";

export default async function HomePage() {
  await withAuth({
    ensureSignedIn: true,
  });

  return (
    <HomeLanding>
      <HomeClient />
    </HomeLanding>
  );
}
