"use client";

import { startTransition, type FormEvent } from "react";

/**
 * Submit a `<form action={fn}>` without React resetting it afterwards.
 *
 * React 19 calls `form.reset()` once a form action finishes, after its own DOM
 * updates. A reset puts each control back to its *default*, and a controlled
 * control's default is not its current value: a `<select value>` never gets a
 * default-selected option, so it falls back to its first option, and a
 * controlled checkbox falls back to the state it mounted with. React does not
 * write them again because no component state changed.
 *
 * That is how pressing Save on an experience, even with "No changes to save.",
 * left the hidden native selects wrong while the drawn buttons still showed the
 * right choice -- and the *next* Save posted organization, employment and
 * location as the first option and blank. On the access matrix the same reset
 * put a grant ticked or unticked since mount back to its mount state, which
 * could re-grant what somebody had just removed.
 *
 * So the form keeps `action={action}`, which is what posts before hydration,
 * and adds this as `onSubmit`: it takes over once hydrated, builds the same
 * FormData the browser would (including the pressed submit button) and hands it
 * to the action inside a transition, which keeps the pending flag from
 * `useActionState` working. Calling the action directly this way is not a form
 * action submission, so nothing is reset.
 *
 * **Every admin `<form action={fn}>` uses this.** `lib/admin/form-reset.test.ts`
 * fails on one that does not.
 */
export function useActionSubmit(action: (data: FormData) => void) {
  return function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(event.currentTarget, submitter);
    startTransition(() => action(data));
  };
}
