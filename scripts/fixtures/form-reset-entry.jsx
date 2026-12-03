import { useActionState, useState } from "react";
import { createRoot } from "react-dom/client";

import { AdminDatePicker } from "@/components/admin/controls/date-picker";
import { AdminSelect } from "@/components/admin/controls/select";
import { useActionSubmit } from "@/components/admin/use-action-submit";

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

window.__posts = { fixed: [], control: [] };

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

createRoot(document.getElementById("root")).render(
  <>
    <Probe id="fixed" guarded />
    <Probe id="control" guarded={false} />
  </>,
);
