import { useActionState, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import { AdminDatePicker } from "@/components/admin/controls/date-picker";
import { AdminSelect } from "@/components/admin/controls/select";
import { Field } from "@/components/admin/field";
import { RecordFields } from "@/components/admin/record-fields";
import { useActionSubmit } from "@/components/admin/use-action-submit";
import { useSaveShortcut } from "@/components/admin/use-save-shortcut";
import { useUnsavedGuard } from "@/components/admin/use-unsaved-guard";
import { ConfirmDialogProvider, useConfirm } from "@/components/providers/confirm-dialog";
import { recordVersion, VERSION_FIELD } from "@/lib/admin/record-version";

/*
 * Two forms built the way the admin's are, differing in exactly one prop.
 * `fixed` has the same onSubmit the real forms carry; `control` has not, and is
 * there so the harness can see the bug it guards: if React ever stops resetting
 * a form after an action, the control stops differing and the harness says so.
 */
const ORGS = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Beta" },
  { value: "c", label: "Gamma" },
];

// Stands in for the loading bar, which counts every anchor click it sees in document capture.
window.__barStarts = 0;
document.addEventListener("click", (event) => { if (event.target.closest?.("a[href]")) window.__barStarts += 1; }, true);

window.__posts = { fixed: [], control: [], keyed: [], unkeyed: [], shortcut: [] };


function Probe({ id, guarded }) {
  const [org, setOrg] = useState("c");
  const [loc, setLoc] = useState("b");
  const [day, setDay] = useState("2024-05-06");
  const [grant, setGrant] = useState(false);

  const [, action] = useActionState(async (previous, data) => {
    await Promise.resolve();
    window.__posts[id].push(JSON.stringify(Array.from(data.entries())));
    return previous + 1;
  }, 0);
  const onSubmit = useActionSubmit(action);

  return (
    <form id={id} action={action} onSubmit={guarded ? onSubmit : undefined}>
      <AdminSelect name="org" value={org} onValueChange={setOrg} options={ORGS} required />
      <AdminSelect name="loc" value={loc} onValueChange={setLoc} options={ORGS} />
      <AdminDatePicker name="day" value={day} onValueChange={setDay} withTime={false} />
      <input type="checkbox" name="grant" checked={grant} onChange={(event) => setGrant(event.target.checked)} />
      <button type="button" data-edit onClick={() => { setOrg("b"); setLoc("c"); setGrant(true); }}>
        Edit
      </button>
      <button type="submit" data-save>
        Save
      </button>
    </form>
  );
}

/*
 * The revalidation case. One record form, built the way RecordForm builds it:
 * the <form> and its action state stay, the fields are keyed on recordVersion.
 * `keyed` uses the real RecordFields; `unkeyed` is the same Field markup with no
 * key, there to prove the harness can see stale state. "Revalidate" swaps the
 * props for ones whose values differ, as a save elsewhere would.
 */
const FIELDSETS = [
  {
    fields: [
      { name: "org", label: "Organization", kind: "reference", options: ORGS },
      { name: "day", label: "Day", kind: "date" },
      { name: "title", label: "Title", kind: "text" },
    ],
  },
];
const OLD = { org: "a", day: "2024-01-01", title: "Old title" };
const NEW = { org: "c", day: "2025-02-03", title: "New title" };

function Record({ id, keyed }) {
  const [values, setValues] = useState(OLD);
  const [, action] = useActionState(async (previous, data) => {
    await Promise.resolve();
    window.__posts[id].push(JSON.stringify(Array.from(data.entries())));
    return previous + 1;
  }, 0);
  const onSubmit = useActionSubmit(action);
  const version = useMemo(() => recordVersion(values, {}), [values]);

  return (
    <form id={id} action={action} onSubmit={onSubmit}>
      {keyed ? (
        <RecordFields
          key={version}
          fieldsets={FIELDSETS}
          inlines={[]}
          inlineRows={{}}
          values={values}
          fieldErrors={{}}
          locked={false}
        />
      ) : (
        FIELDSETS[0].fields.map((field) => (
          <Field key={field.name} field={field} value={values[field.name] ?? null} />
        ))
      )}
      <button type="button" data-revalidate onClick={() => setValues(NEW)}>
        Revalidate
      </button>
      <button type="submit" data-save>
        Save
      </button>
    </form>
  );
}

/*
 * The unsaved-changes guard on the real RecordFields, inside the real confirm
 * provider, with an in-page link to somewhere else. Only a link is clicked: the
 * stubbed router records pushes, and an unintercepted click is stopped by the
 * page's own handler so the harness never navigates away.
 */
function Guarded() {
  const formRef = useRef(null);
  const version = useMemo(() => recordVersion(OLD, {}), []);
  useUnsavedGuard(formRef, version, { disabled: false });
  return (
    <form id="guarded" ref={formRef} onSubmit={(event) => event.preventDefault()}>
      <RecordFields key={version} fieldsets={FIELDSETS} inlines={[]} inlineRows={{}} values={OLD} fieldErrors={{}} locked={false} />
      <a id="elsewhere" href="/elsewhere" onClick={(event) => { event.preventDefault(); window.__clicks = (window.__clicks || 0) + 1; }}>
        Elsewhere
      </a>
    </form>
  );
}

/*
 * Ctrl/Cmd+S, wired the way RecordForm wires it: the real RecordFields, the
 * hidden version input, useActionSubmit and useSaveShortcut on one form. The
 * harness compares what the shortcut posts with what the Save button posts, and
 * opens the real confirm dialog to prove the shortcut stands down behind it.
 */
function Shortcut() {
  const formRef = useRef(null);
  const confirm = useConfirm();
  const [, action] = useActionState(async (previous, data) => {
    await Promise.resolve();
    window.__posts.shortcut.push(JSON.stringify(Array.from(data.entries())));
    return previous + 1;
  }, 0);
  const onSubmit = useActionSubmit(action);
  const version = useMemo(() => recordVersion(OLD, {}), []);
  useSaveShortcut(formRef, { disabled: false });
  return (
    <form id="shortcut" ref={formRef} action={action} onSubmit={onSubmit}>
      <input type="hidden" name={VERSION_FIELD} value={version} />
      <RecordFields key={version} fieldsets={FIELDSETS} inlines={[]} inlineRows={{}} values={OLD} fieldErrors={{}} locked={false} />
      <button type="button" data-ask onClick={() => void confirm({ title: "Shortcut probe", label: "Go" })}>
        Ask
      </button>
      <button type="submit" data-save>
        Save
      </button>
    </form>
  );
}

createRoot(document.getElementById("root")).render(
  <ConfirmDialogProvider>
    <Probe id="fixed" guarded />
    <Probe id="control" guarded={false} />
    <Record id="keyed" keyed />
    <Record id="unkeyed" keyed={false} />
    <Guarded />
    <Shortcut />
  </ConfirmDialogProvider>,
);
