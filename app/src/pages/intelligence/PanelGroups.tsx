/**
 * The three panel groups, rendered in the order the argument makes.
 *
 * ## Why the group is a section with a heading and a lede
 *
 * Eight panels in a flat list is the dashboard the brief forbids. Each group says what its panels
 * have in common before showing them, so a reader can skip a whole group they are not asking
 * about — "the run" is irrelevant to someone who only wants to know whether the venue is a single
 * point of failure.
 *
 * ## Why the run group gets a different component
 *
 * The first two groups render panels from committed files and are gated by nothing. The third
 * renders explanations and a refusal, because it has no run to compare. That difference is
 * structural, not cosmetic, so it is a different component rather than a branch inside one render
 * function.
 *
 * ## Why the panels come from the group table rather than from a literal list
 *
 * `PANEL_GROUPS` is the only place that says which panel sits in which group. Rendering from it
 * means a panel cannot be listed in one group and drawn in another, and a panel added to the table
 * cannot be silently forgotten here. The union on the group is what lets each branch receive only
 * the props its family needs, with no cast.
 *
 * ## Why the readings are a prop and not a hook call
 *
 * Both views read the same four panels, and the page owns that read. A hook call here would mount a
 * second read for the Advanced view alone and let the two views drift.
 */
import { PANEL_GROUPS } from "./panel-groups.js";
import { RecordedPanel } from "./RecordedPanels.js";
import { RunPanels } from "./RunPanels.js";
import type { Capability } from "../../state/capability.js";
import type { PanelGroup } from "./panel-groups.js";
import type { PanelDetail } from "../../components/panel-detail.js";
import type { RecordedInput } from "./RecordedPanels.js";
import type { RecordedReadings } from "./useRecordedReadings.js";
import type { ViewMode } from "../../components/ViewToggle.js";

export type PanelGroupsProps = {
  readonly readings: RecordedReadings;
  readonly capability: Capability;
  readonly detail: PanelDetail;
  readonly mode: ViewMode;
};

export function PanelGroups(props: PanelGroupsProps) {
  return (
    <>
      {PANEL_GROUPS.map((group) => (
        <PanelGroupSection key={group.id} group={group}>
          <GroupBody group={group} props={props} />
        </PanelGroupSection>
      ))}
    </>
  );
}

/** One group's panels, chosen by the group's own kind. */
function GroupBody({ group, props }: { readonly group: PanelGroup; readonly props: PanelGroupsProps }) {
  if (group.kind === "simulated") return <RunPanels capability={props.capability} mode={props.mode} />;

  const input: RecordedInput = {
    readings: props.readings,
    detail: props.detail,
    mode: props.mode,
  };

  return (
    <>
      {group.panels.map((id) => (
        <RecordedPanel key={id} id={id} input={input} />
      ))}
    </>
  );
}

/**
 * One group: its heading, its lede, and its panels.
 *
 * The heading's `id` is derived from the group's own id so a deep link or a test can address a
 * group without a second table of anchor names.
 */
function PanelGroupSection({
  group,
  children,
}: {
  readonly group: PanelGroup;
  readonly children: React.ReactNode;
}) {
  const headingId = `panel-group-${group.id}`;

  return (
    <section className="panel-group" aria-labelledby={headingId}>
      <header className="panel-group__head">
        <h2 className="panel-group__title" id={headingId}>
          {group.title}
        </h2>
        <p className="panel-group__lede">{group.lede}</p>
      </header>
      <div className="panel-group__body">{children}</div>
    </section>
  );
}
