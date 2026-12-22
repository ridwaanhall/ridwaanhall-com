import { notFound } from "next/navigation";

import { Footer } from "@/components/foothill/footer";
import { SiteShell } from "@/components/foothill/site-shell";
import { AccountPanel } from "@/components/layout/account-panel";
import { getAboutData } from "@/lib/data/about";
import { getHiringData, getOpenToWorkData } from "@/lib/data/openhire";
import { getImageSettings } from "@/lib/data/site-settings";

/**
 * The public site's chrome.
 *
 * `about` is fetched once here and handed to the shell, rather than each page
 * fetching it: several places need it per request, and the layout is the one
 * place that renders for all of them.
 *
 * The account panel is the one thing here that depends on who is asking, and
 * it asks in the browser: awaiting the session here would make every page on
 * the site dynamic.
 *
 * The key is there because the navbar renders this element in two places --
 * the bar and the mobile menu -- each inside a children array, and React
 * warns about an unkeyed list child on every page without it.
 */
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [about, openToWork, hiring, images] = await Promise.all([getAboutData(), getOpenToWorkData(), getHiringData(), getImageSettings()]);
  // Every page in this group renders the profile, so without a Profile row
  // there is no site to show. `notFound()` rather than an empty shell: half a
  // layout around a page that cannot be right is worse than saying so.
  if (!about) notFound();

  return (
    <SiteShell
      about={about}
      images={images}
      account={<AccountPanel key="account-panel" />}
      footer={
        <Footer
          about={about}
          availability={openToWork?.availability || null}
          hiringStatus={hiring?.hiring_status || null}
        />
      }
    >
      {children}
    </SiteShell>
  );
}
