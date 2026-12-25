// Omat's "Henkilöt": each person the user acts for, who can act for the user, and the way to
// My people.
import { useEffect, useState } from "react";
import { Avatar, CountBadge, Link, Skeleton } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { fullName, myPeoplePath, personPath, type MyPerson } from "../../lib/my-people";
import { whoCanActPath } from "../../lib/navigation";
import { OmatRow, SECTION_HEADING } from "./parts";

export function PeopleBlock() {
  const t = useTranslations("omat");
  const myPeople = useTranslations("myPeople");
  const locale = useLocale() === "en" ? "en" : "fi";
  const call = useAuthorized();
  const [people, setPeople] = useState<readonly MyPerson[] | "failed" | null>(null);

  // Only `people`, the persons the user acts for now. The answer's `requests` give no access,
  // so nobody in them is shown here.
  useEffect(() => {
    let active = true;
    call((headers) => browserApi.GET("/me/people", { headers })).then(
      ({ data }) => {
        if (active) setPeople(data ? data.people : "failed");
      },
      () => {
        if (active) setPeople("failed");
      },
    );
    return () => {
      active = false;
    };
  }, [call]);

  return (
    <section aria-labelledby="people-heading" className="flex flex-col gap-2">
      <h2 id="people-heading" className={SECTION_HEADING}>
        {t("peopleHeading")}
      </h2>
      {people === null ? (
        <Skeleton label={myPeople("loading")} />
      ) : people === "failed" ? (
        <p role="alert">{myPeople("loadFailed")}</p>
      ) : null}
      <ul className="-mx-4">
        {Array.isArray(people) &&
          people.map(({ person, relationship }: MyPerson) => (
            <li key={person.id}>
              <OmatRow
                href={personPath(person.id, locale)}
                title={fullName(person)}
                description={myPeople(`relationship.${relationship}`)}
                lead={<Avatar name={fullName(person)} tone="solid" />}
              />
            </li>
          ))}
        <li>
          <WhoCanActRow />
        </li>
      </ul>
      <p className="pt-2">
        <Link variant="standalone" href={myPeoplePath(locale)}>
          {t("allPeople")}
        </Link>
      </p>
    </section>
  );
}

/**
 * "Kuka voi toimia puolestani" with the number of requests the viewer may decide. No number at
 * zero or when the requests can't be loaded; a screen reader hears the count in words.
 */
function WhoCanActRow() {
  const t = useTranslations("omat");
  const whoCanAct = useTranslations("whoCanAct");
  const locale = useLocale() === "en" ? "en" : "fi";
  const call = useAuthorized();
  const [count, setCount] = useState(0);

  useEffect(() => {
    let active = true;
    call((headers) => browserApi.GET("/me/delegation-requests", { headers })).then(
      ({ data }) => {
        if (active && data) setCount(data.items.length);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [call]);

  return (
    <OmatRow
      href={whoCanActPath(locale)}
      title={whoCanAct("ownTitle")}
      description={count > 0 ? t("requestsWaiting", { count }) : t("whoCanActDescription")}
      trail={count > 0 && <CountBadge count={count} label={t("pendingDecisions", { count })} />}
    />
  );
}
