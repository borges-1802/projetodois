"use client";

import { startTransition, useActionState, type SubmitEvent } from "react";
import { guard } from "./guard";

export function useFormAction<S>(
  run: (previous: S | null, data: FormData) => Promise<S | null>,
  failure: S,
) {
  const [state, action, pending] = useActionState<S | null, FormData>(
    (previous, data) => guard<S | null>(() => run(previous, data), failure),
    null,
  );

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    // o botão que enviou não entra no FormData sozinho
    const submitter = event.nativeEvent.submitter;
    if (submitter instanceof HTMLButtonElement && submitter.name) data.append(submitter.name, submitter.value);
    startTransition(() => action(data));
  };

  return { state, pending, failed: state === failure, form: { action, onSubmit } };
}
